# CODE-DOCUMENTATION-DELTA — ORI-CHALLENGE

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
