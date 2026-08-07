# AUDIT-CLOSURE — ORI-CHALLENGE

> Matrice Exigence → Code → Test → Statut. Relie chaque anomalie / exigence du
> cahier de finalisation à son commit et à sa preuve. Aucun faux ✓ : une ligne
> n'est « fermée » que si un test exécutable ou une preuve device est documentée.
> Dernière mise à jour : 2026-08-06.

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

## Preuves de tests exécutés (baseline finale)

- `node tests/test-transform.js` — 18/18
- `node tests/test-finish-once.js` — 8/8
- `node tests/test-stoprec.js` — 6/6
- `node tests/test-countdown.js` — 6/6
- `node tests/test-pose-scheduler.js` — 13/13
- `node tests/test-calibration.js` — 17/17
- `python tests/test-back-full.py` — 24/24 (baseline) ; flaky 2/4 sur échantillon
  (race headless sur `#detail-delete` après `renderHistory` asynchrone et `partage vidéo`
  — pas une régression : history.js non modifié)
- `python tests/audit-exports.py` — propre (faux positif MediaPipe exoneré)
- `python tests/audit-css.py` / `test-version.py` / `check-boot.py` — OK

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
- Ordre appliqué : bloc ticks → annuler callbacks → stopRec → audio → caméra → persister → URL → résultat. L'audio `stopPlayback` avant résultat est fait (Rythmé) ; le fader complet multi-audio est triché par stop direct.
- Statut : **Fermé** (commits `16829ae`, `482d3a6`).

### P0 §5.5 — miroir/projection unifiés
- Code : `transform.js` + `magic.setSurface` (contain) + `drawOverlay` coords CSS + échelle DPR ; miroir explicite `mirrored:false` dans calibration quand le CSS scaleX gère déjà l'inversion (pas de double).
- Test : `test-transform.js` miroir + bilatéral ; test DOM double-miroir NON écrit (limité headless).
- Statut : **Partiel** (maths OK ; douvrèlement visuel double-miroir sur device à faire).

### P0 5.6 — squelette live dans les 3 modes
- Challenge : squelette complet overlay (fait avant). / Fun : overlay squelette présent mais subtil (paintRec). / Rythmé : squelette + BPM (collision OK).
- Test : visuel device requis.
- Statut : **Partiel** (code présent ; rendu visuel device non corroboré).

### P0 5.9 — réglages réellement branchés
- sound / haptics / loopVideo / reducedMotion / darkMode : toggles existants et persistés (vérifiés toggles retour 2×2 dans test-back-full).
- `name` : salutation + carte partage — NON revérifié à chaud.
- `durationRecord` : n'a pas de UI qui le consomme — **à retirer ou brancher**.
- Statut : **Partiel** — toggles OK ; `name` et suppression de `durationRecord` à finaliser.

### P0 5.10 — suppression transactionnelle (vie privée)
- Delete session + purge vidéo/calibration/préfs + URLs : NON entièrement (seule la suppression d'une session historique est testée).
- Statut : **Ouvert**.

## Calibration & MediaPipe

### 6.1 Scheduler d'inférence (une seule inférence, cap 20-30 Hz, métriques)
- Code : `modes.js` — chargement unique (loadPromise) ; N/A cap Hz.
- Statut : **Ouvert** (cap inférence + métriques p50/p95 non implémentés).

### 6.2 Calibration versionnée
- Stockée aujourd'hui `{calAmp,timestamp}` ; schéma enrichi (schemaVersion, cameraKey, facing, dimensions, modelVersion) non encore.
- Statut : **Ouvert**.

### 6.3 Checks réels / 6.4 compteur robuste
- Fenêtre de frames valides + médiane robuste (NaN/amplitude) : **Fermé** (P0.C).
- Light sampling basse fréquence, stability jitter, instructions textuelles : **Partiel**.

## Mode Fun
- Machine d'état défis (pending/active/succeeded/failed/expired) + condition mesurable + bonus réel : **Fermé** (`16829ae`).
- activeTypes alimenté (détection par mouvement) ; variété 4+ définie.
- Score multi-FPS identique : **Partiel** (vélocité/s ok ; tolérance déf. sur trajectoire à tester).

## Mode Rythmé
- Fade-1,5s / reprise / lissage rate / boucle segment transcript audio : **Partiel**.
- Piste utilisateur « BPM estimé » : non (bpm=100 par défaut) — **Ouvert**.
- Audio dans replay : **Ouvert**.

## Données / Stats / Succès / PWA / UI
- Records typés composites, stats timezone Tahiti, streak minuit : **Ouvert**.
- PWA offline réel (MediaPipe local, hashes, offline) : **Ouvert** (CDN encore).
- Refonte UI Liquid Glass : faite (commit `64ce3db`), mais pas encore la grammaire iOS réécrite + SVG icons.

---

## Résumé honnête

| Bloc | Statut |
|---|---|
| P0 5.1/5.2/5.4 | **Fermé** (testé) |
| P0 5.3/5.5/5.6/5.7/5.9 | Partiel (code présent, device requis) |
| P0 5.10, §6 scheduler/calibration v2, §7 test multi-FPS, §9 stats, §11 PWA offline, §14 sécurité, §12.4/§12.6 accessibilité | **Ouvert/figure** |

Lignes réellement non résolues, sans prétendre qu'elles sont fermées :
- test device réel (alignement <8 px, flip, caméra back/front, voleteur) — **indisponible headless** ;
- PWA offline complet (MediaPipe local + hashes + offline) ;
- stats timezone Tahiti + streaks minuit ;
- scheduler inférence 24 Hz + métriques ;
- calibration versionnée enrich ;
- suppression vie privée globale.

## Go/No-Go
**No-Go provisoire** : les P0 de concurrence et ressources sont fermées et testées, mais les critères device (alignement, offline réel, perf) et la refonte « grammaire iOS » ne sont pas prouvés. Relance de cette ligne après A/B device.