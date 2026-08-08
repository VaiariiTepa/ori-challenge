# CODE-DOCUMENTATION-DELTA — ORI-CHALLENGE

> Écarts entre la documentation et le code réellement exécuté (2026-08-06).
> Règle : la doc doit décrire l'état réel, pas l'état souhaité.

## Écarts constatés et résolus

| Doc / claim | Code réel | Décision |
|---|---|---|
| ANIMATIONS-TECHNIQUES.md, EFFETS-VISUELS.md, DESIGN-SYSTEM.md : « GSAP est la bibliothèque d'animation unique du projet » | **Aucun import GSAP** — aucune balise GSAP dans index.html ; animations = CSS keyframes + RAF natif | La doc décrit un état voulu. Pas d'ajout de GSAP (pas de nouvelle dépendance) : **les 3 docs doivent être réécrites** (animation CSS/RAF) — delta signalé, docs obsolètes |
| sw.js : « Offline complet (PW-04) » | SHELL incomplet (3 modules manquants) + MediaPipe CDN jamais caché | **Corrigé** : SHELL complet (23 modules) ; passe audit = cache runtime CDN, remplacé par la passe offline réel = MediaPipe vendored `vendor/mediapipe/0.10.14/` (bundle+WASM+modèle) dans SHELL cache-first — offline réel au 1er lancement (voir OFFLINE-STATUS.md) |
| AUDIT-CLOSURE §5.7 « replay avec audio présent en Rythmé via MediaRecorder » | Aucune piste audio dans le flux recorder ; de plus **le recorder n'était jamais démarré en Rythmé** | **Corrigé** (A-02 + A-04) : `startRec(createAudioCapture())` en Rythmé |
| PLAN-REFONTE §5.9 / DESIGN-SYSTEM : réglage `durationRecord` | Aucune UI ne le consomme | **Corrigé** (passe 3) : supprimé des défauts + purgé |
| EFFETS-VISUELS.md §1 : « count 50, maxCount 200, spawnRate 5 » | magic.js : `MAX_PARTICLES = 200`, spawn par événement (pas de spawnRate global), boucle pilotée par setEnabled | **Résolu** : EFFETS-VISUELS.md §1.4 décrit l'état réel (déclencheurs squelettiques, signatures par geste, FluidDustParticle, cap 200) |
| ROADMAP Feature 5 : « miniatures vidéo » dans l'historique | Historique : pastille emoji (pas de miniatures) | Claim non tenu → à retirer ou implémenter (P2) |
| DESIGN-SYSTEM §3.6 : « Correction ± » sur le résultat | Aucun bouton ± dans index.html / résultat | Claim non tenu → **à retirer** (succès `corrected` reste dans le schéma mais sans UI) |
| DESIGN-SYSTEM §3.1 : splash 2-3 s | Splash 800 ms (P2.F, préchauffage idle) | Doc obsolète → mettre à jour |
| AUDIT-CLOSURE §6.1/§6.2 (matrice précédente) : « Ouvert » | Scheduler 24 Hz (pose-scheduler.js) + calibration versionnée (schemaVersion 2) implémentés et testés | **Corrigé en passe 3** (docs alignées) |
| ANIMATIONS-TECHNIQUES : `gsap.globalTimeline.clear()` sur reduced motion | Aucun GSAP ; reduced motion géré par CSS + `prefers-reduced-motion` | Doc obsolète (risque décrit n'existe pas dans le code réel) |
| PLAN-REFONTE : « 16 succès » (stats.js `ACHIEVEMENTS`) | 15 succès + 1 spécial (météo, `test: () => false`) exclus du total déblocable | 15 déblocables — la doc doit dire 15 (+1 réservé) |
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
Réécrire ANIMATIONS-TECHNIQUES.md / EFFETS-VISUELS.md / DESIGN-SYSTEM.md
(sections GSAP + splash + correction ± + miniatures) pour refléter l'état
réel. Le présent document sert de registre jusqu'à cette réécriture.
