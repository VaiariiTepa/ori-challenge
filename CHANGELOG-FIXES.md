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

## Passe 2 — finalisation P0 (2026-08-06)

| Cause | Correction | Test |
|---|---|---|
| **P0 5.1** stopRec non idempotent | `video.js` : stopPromise partagée (appels simultanés → même promesse), onerror + timeout de secours 1.5s, onstop jamais écrasé | `test-stoprec.js` 6/6 |
| **P0 5.2** countdown lançait Run après Back | countdowns annulables : token + vérification écran/mode à chaque tick et avant Run (3 modes) | `test-countdown.js` 6/6 |
| **P0 5.4** caméra active derrière Résultat | `closeCamera()` avant `router.show('result')` (3 modes) + révocation Object URL replay au remplacement et au back ; `stopPlayback()` en Rythmé | back-full 24/24 |
| **P0 §7** +50 si défi affiché à la fin | machine d'état défi (pending→active→succeeded/failed/expired), condition MESURABLE par défi, +50 uniquement sur réussite réelle via advanceChallenge | back-full 24/24 |
| **§3** commande unique de validation | `package.json` + `npm test` (unitaires node + audits python + lint ESM + e2e) | `npm test` exécuté |
| **§3** faux positif MediaPipe | `audit-exports.py` : exonère les imports CDN (FilesetResolver, PoseLandmarker) | audit-exports propre |

### Reste ouvert (voir AUDIT-CLOSURE.md pour la matrice complète)
P0 5.3/5.5/5.6/5.7 partiels (device requis), PWA offline réel, refonte
« grammaire iOS » (SVG icons, OKLCH, tokens rationalisés), accessibilité avancée,
fade Rythmé vers zéro sur silence, test Fun multi-FPS, records typés `metricType`.

## Passe 3 — audio, vie privée, timezone, onboarding (2026-08-06)

| Cause | Correction | Test |
|---|---|---|
| **P0 §5.8** le passage sélectionné n'était jamais bouclé : `playTrack` activait `source.loop` sans `loopStart`/`loopEnd` → boucle du buffer entier | `audio.js` : validation `0 ≤ start < end ≤ durée` (repli boucle complète), affectation `source.loopStart`/`source.loopEnd`, clamp start négatif ; track inconnu → `false` propre | `test-audio-loop.js` 22/22 (nouveau) |
| **P0 §5.9** `durationRecord` réglage fantôme (aucune UI) + nom absent de la carte de partage | retiré des défauts + purgé si persisté (`storage.js` getSettings) ; `share.js` : « Bravo {nom} ! » sur la carte (texte canvas tronqué 20 car., zéro injection) | `test-storage.js` 21/21 (nouveau) |
| **P0 §5.10** « Vider l'historique » laissait vidéos IndexedDB + calibration | `clearVideos()` + `purgeAllData()` (historique+vidéos+calibration+préférences+nom+onboarding), échec IDB signalé `ok:false` non bloquant ; bouton « Vider mes données » (Réglages>Données) + toasts succès/échec ; « Vider l'historique » purge aussi les vidéos | `test-storage.js` 21/21 (purge, échec clear, échec open, trim, delete) |
| **§8** BPM utilisateur faux 100 silencieux | étiquette « BPM estimé » + curseur 60-180 ajustable (`rythme.js`), `bpmEstimated` sur l'import ; affichage live « BPM estimé » honnête | `test-audio-loop.js` (rateToBpm/cadenceToRate) |
| **§9.2** streak/courbe découpés en UTC naïf (`date.slice(0,10)`) | `stats.js` : `dayKeyTahiti()` (Intl Pacific/Tahiti, repli documenté) appliqué à streak/streakFrom/progression + horloge injectable `__setNow` | `test-stats-timezone.js` 11/11 (23:59 vs 00:00 Tahiti, hier inclus, trou, buckets) |
| **§13** « Revoir le tutoriel » attendait un rechargement | `onboarding.js` exporte `showOnboarding()` ; `settings.js` l'ouvre immédiatement (fin → retour Home) | E2E section J (overlay ouvert sans reload) |
| **§5.8/§8** `playTrack` échouait sans être vérifié → run silencieux non signalé | `rythme.js` : retour de `playTrack` contrôlé → toast « Audio indisponible — session silencieuse » (acceptation explicite) | lint + E2E |
| **§9.2** pas de jour en ms → risque DST du fuseau local | `stats.js` : `DAY_MS = 86400000` (`d.setTime(d.getTime() - DAY_MS)`) dans streak/streakFrom/progression | `test-stats-timezone.js` 11/11 |
| E2E flaky `#detail-delete` (DOM stale avant re-render async) | `test-back-full.py` : `wait_for_function` sur le re-rendu au lieu d'un sélecteur déjà présent | E2E stable |
| CSS : classes BPM manquantes | `feature2.css` : `.rythme-bpm-row` / `.rythme-bpm-value` définies | audit-css : non définies repassées à 1 (artefact `glow-` connu) |

## Fichiers modifiés (passe 3)

`modules/audio.js` · `modules/storage.js` · `modules/stats.js` · `modules/settings.js` ·
`modules/share.js` · `modules/rythme.js` · `modules/onboarding.js` · `index.html` ·
`styles/feature2.css` · `package.json` ·
`tests/test-audio-loop.js` (nouveau) · `tests/test-storage.js` (nouveau) ·
`tests/test-stats-timezone.js` (nouveau) · `AUDIT-CLOSURE.md` · `CHANGELOG-FIXES.md`
