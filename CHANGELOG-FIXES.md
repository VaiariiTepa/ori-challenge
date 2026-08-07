# CHANGELOG-FIXES — ORI-CHALLENGE

> Corrections appliquées lors de la mission « corriger le mode Fun et les défauts partagés ».
> Chaque entrée : cause racine → correction → fichier(s) → test.

## P0.A — Squelette / effets visuels alignés avec le corps (cause principale)

**Cause racine** : les landmarks MediaPipe sont normalisés dans le repère de l'image
source, mais `drawSkeleton` les projetait par multiplication brute (`lm[i].x * w`),
la vidéo était dessinée en `contain`/`cover` avec offsets, `magic.js` utilisait une
autre multiplication brute, et le miroir CSS n'était pas cohérent entre surfaces.
Résultat : squelette et emojis affichés loin du corps.

**Correction** : source unique de vérité `modules/transform.js`
(`computeVideoTransform` + `mapLandmark`) avec contain/cover/offset/miroir.
Appliqué à : `video.js` (paintRec en cover 540×960 + drawSkeleton transform-aware),
`challenge.js`/`fun.js`/`rythme.js` (drawOverlay en contain, coords CSS + échelle DPR),
`magic.js` (ancres hipJet/clap/trail/explosion via le même transform, `setSurface`
branchée au startRun des 3 modes).

**Test** : `tests/test-transform.js` — 18/18 (16:9, 4:3, 9:16, cover/contain, offsets,
DPR, miroir, bilatéral).

## P0.B — Calibration polluée par l'état précédent (les 3 modes)

**Cause racine** : `enterFunCalibration`/`enterCalibration`/`enterRythmeCalibration`
ne réinitialisaient pas boucle, counter, progress, checks ni callbacks async antérieurs.

**Correction** : reset complet (stopCalLoop, counter.reset, speed='standard', `0/3`,
checks remis à zéro) + **token de session** (`calSessionToken`) : toute callback
async/détection d'une session précédente est ignorée (y compris les `setTimeout`).

## P0.C — Validation de calibration trop permissive

**Cause racine** : le compteur de calibration recevait chaque frame sans vérifier la
fiabilité de la pose.

**Correction** : fenêtre stable de **10 frames valides** (visibilité > 0.5 + cadrage)
avant d'envoyer au counter ; médiane robuste (filtre NaN/amplitude ≤ 0) ; angle non
bloquant en Fun/Rythmé mais pose+cadrage obligatoires.

## P1.C — Score Fun indépendant du FPS + défis garantis

**Cause racine** : `detectMoveTypes` utilisait le déplacement entre frames sans `dt`
→ le score variait selon le FPS ; `maybeSpawnChallenge` était probabiliste (2 %) →
pouvait ne jamais déclencher ; `fun.activeTypes` jamais alimenté.

**Correction** :
- vélocités **par seconde** (dt borné 8–240 ms), seuils en unités/s normalisées ;
- garantie **≥ 1 défi par session** (force déterministe après 2 s si aucun actif) ;
- `challengeCount` reset à chaque run.

## P1.D — Finalisation unique (les 3 modes)

**Cause racine** : la fin automatique (timer), le bouton Stop, le Back et une erreur
pouvaient déclencher plusieurs finalisations (double sauvegarde / vidéo / navigation) ;
les boucles reprogrammaient une frame même après la fin.

**Correction** : pattern `running / finishing / finishOnce` idempotent — toutes les
sources convergent vers une seule promesse ; la boucle ne reprogramme plus après fin.

**Test** : `tests/test-finish-once.js` — 8/8 (fin auto unique, Stop double, course
timer/Stop → 1 sauvegarde, idempotence).

## P1.E — Caméra / recorder robustes

**Cause racine** : `openCamera` ne stoppait pas l'ancien stream avant réouverture,
autorisait deux ouvertures concurrentes, n'attendait pas les métadonnées ; `play()`
pouvait bloquer le flux en headless.

**Correction** : stop de l'ancien stream + `openPromise` (anti-concurrence) + attente
`loadedmetadata` (timeout 1.5 s) + `play()` **non-bloquant** ; garde canvas dans
`paintRec` ; `stopRec()` idempotent (état `inactive` → resolve null).

## P2.F — Performance / lancement

**Cause racine** : splash bloquant 2400 ms ; `loadModel` sans promesse mémorisée
(initialisations concurrentes possibles) ; pas de préchauffage.

**Correction** :
- splash ramené à **800 ms** + préchauffage du modèle en **idle task** après l'affichage
  (jamais avant un geste utilisateur) ;
- `loadModel` mémorise sa promesse (une seule initialisation ; retentative sur échec).

## Non couvert (honnête)

- Hébergement local + versionnage du modèle MediaPipe et ajout au cache PWA (offline
  complet) : **non fait** — nécessite de télécharger les assets et de modifier sw.js.
- Cap d'inférence 20-30 fps avec mesure réelle : **non fait** (requiert instrumentation
  + décision produit sur la fluidité).
- Tests Playwright avec flux vidéo factice (Challenge/Fun/Rythmé) : **non faits** —
  Playwright non installé sur ce poste ; les tests Python + node couvrent l'essentiel.
- Test fuite (10 navigations, zéro piste/RAF/timer orphelin) : **non fait**.
- Validation device réel (alignement < 8 px sur 16:9/4:3/9:16, recalibration Fun à 0/3,
  emojis sur la bonne articulation) : **à faire par Vaiarii en HTTPS** — le headless
  ne peut pas prouver le rendu visuel.

## Fichiers modifiés

`modules/transform.js` (nouveau) · `modules/video.js` · `modules/modes.js` ·
`modules/challenge.js` · `modules/fun.js` · `modules/rythme.js` · `modules/magic.js` ·
`modules/main.js` · `tests/test-transform.js` (nouveau) · `tests/test-finish-once.js` (nouveau)
