# PLAN DE CORRECTION — ORI-CHALLENGE

> **Archive datée.** Ce document décrit une revue antérieure. Pour les défauts ouverts, les correctifs actuels et les tests réellement exécutés, lire [STATUS.md](STATUS.md). Les mentions de clôture ci-dessous restent limitées à leur date et à leur périmètre.

## Fonctionnement global (sprints, caméra, calibration) + Mode Fun & effets magiques

**Date** : 2026-08-07
**Cible** : l'agent local qui exécutera ces corrections sur `C:\xampp\htdocs\ori-challenge`.
**Règle d'or pour l'agent** : ne rien casser des tests existants (`npm run test:unit` doit rester vert), préserver le style du projet (ESM, modules/…, commentaires FR), et **exécuter les tests après chaque groupe de corrections** (section 5).

> ## ✅ STATUT : EXÉCUTÉ (2026-08-07)
> Ce plan a été **exécuté intégralement** (Sprints 1–3 + nouveaux tests).
> Résultats : `npm run test:unit` vert (dont 2 nouveaux tests : `test-magic-triggers.js` 14/14,
> `test-fun-move-types.js` 15/15, `test-calibration.js` étendu 34/34), `npm run test:py` vert,
> E2E `test-back-full.py` 26/26, `test-fun-rythme-e2e.py` 6/6, `test-fun-fps-e2e.py` 4/4
> (écart 0,00 % — score 8700 identique à 15/30/60 fps, vs 6791 avant : le type « mains »
> augmente la variété, toujours FPS-indépendant).
> Reste à valider sur **device réel** (non automatisable headless) : alignement < 8 px,
> flip rapide, clap en conditions réelles, poussière sur jambes, label PTS FUN dans le replay.

---

## 0. Résumé exécutif

Le code est globalement sain (E2E 26/26, tests unitaires verts), mais l'audit a trouvé :

- **4 bugs P0 (fonctionnement réellement cassé)** : horloges mélangées dans la calibration (timeout jamais déclenché), horloges mélangées dans `counter.metrics()` (cadence moyenne affichée fausse dans Challenge/Rythmé), revalidation caméra jamais branchée (flip = calibration périmée utilisée), miroir non appliqué au canvas magique créé après coup (particules désalignées en caméra frontale).
- **1 bug P0 vidéo** : `paintRec()` grave « FA'ARAPU » en dur dans la vidéo enregistrée pour **tous** les modes (le replay Fun/Rythmé affiche un mauvais libellé).
- **3 bugs P1** : `fun.activeTypes` jamais alimenté (fonctionnalité « traînée à l'accélération » morte), surface magique calculée une seule fois (peut rester fausse si `videoWidth` = 0 au départ), aucune détection ni effet pour **genoux / jambes / coudes / tête** en Fun (la demande principale).
- **P2 précision/robustesse** : cases de calibration « still » et « checks » jamais alimentées, watchdog de fin de run absent (run bloqué si le flux vidéo se fige), lissage landmarks manquant pour la détection Fun, `magic.resize()` jamais rappelé, incohérences calibration Fun/Rythmé vs Challenge.

---

## 1. Inventaire complet des problèmes

| ID | Gravité | Fichier(s) | Problème |
|----|---------|-----------|----------|
| P0-1 | **P0** | `challenge.js`, `fun.js`, `rythme.js` | Timeout de calibration « Aucun mouvement détecté » **ne se déclenche jamais** : comparaison `t - calStart > 12000` mélange `performance.now()` (rVFC) et `Date.now()` → toujours négatif. La calibration peut rester bloquée indéfiniment sans message. |
| P0-2 | **P0** | `challenge.js`, `rythme.js`, `modes.js` | `counter.metrics(Date.now())` mélange les horloges (`t0` posé en `performance.now()` dans `push()`) → **`avg` (tours/s moyen) affiché faux (~0)** sur l'écran Résultat et enregistré dans l'historique (`cadence`). `peak`, `count`, `reg` sont corrects. |
| P0-3 | **P0** | `challenge.js`, `fun.js`, `rythme.js`, `calibration.js` | `isCalibrationValidForCamera()` est défini et unit-testé mais **jamais branché** dans le flux → flip caméra puis lancement = calibration d'une autre caméra (angles/amplitudes périmés). |
| P0-4 | **P0** | `video.js`, `challenge.js`, `fun.js`, `rythme.js` | Le miroir front est appliqué par `applyMirror()` **à l'ouverture** de la caméra, mais le canvas magique est créé **après** (au start du run) → en caméra frontale, les particules magiques ne sont **pas** reflétées alors que la vidéo l'est → désalignement de tout le run. |
| P0-5 | **P0** | `fun.js`, `challenge.js`, `rythme.js` | `updateMagicSurface()` appelé **une seule fois** au début du run ; si `video.videoWidth === 0` (métadonnées pas encore prêtes), les ancres magiques restent fausses **tout le run**. |
| P0-6 | **P0** | `video.js` (`paintRec`) | Libellé `"FA'ARAPU"` **en dur** dans la vidéo enregistrée pour tous les modes → replay Fun (« PTS FUN ») et Rythmé mal étiquetés. |
| P1-1 | P1 | `fun.js` | `fun.activeTypes` est initialisé mais **jamais alimenté** → le bloc « Accélération → traînée d'effets supplémentaires » (`fun.activeTypes.size >= 2`) est **mort**. |
| P1-2 | P1 | `fun.js` | Détection des types limitée à bassin/tête/bras : **aucun genou, aucune jambe/cheville, aucun coude** (demande explicite). `MOVE_TYPES` sans `genoux`/`jambes`. |
| P1-3 | P1 | `magic.js` | `processLandmarks()` ne déclenche que : hanches (changement de direction), mains (clap), poignets (trail). **Rien pour la tête, les coudes, les genoux, les chevilles/jambes** (demande explicite : poussière magique bras + jambes). |
| P1-4 | P1 | `magic.js` | Détection du claquement de mains fragile : seuil de **distance absolue** (`0.09` normalisé image) → dépend de la distance à la caméra ; pas de test de **vitesse de rapprochement** (clap lent → faux positif) ; prioritise le petit doigt (19/20) au lieu du poignet (15/16). |
| P1-5 | P1 | `magic.js`, `video.js` | `magic.resize()` n'est jamais rappelé (changement d'orientation, barre d'adresse mobile) → désalignement progressif. |
| P2-1 | P2 | `challenge.js`, `rythme.js` | Cases de calibration UI : `checks.still` jamais alimenté (Challenge), `renderChecks()` force tout à false en Rythmé → **cases jamais vertes en Rythmé**. |
| P2-2 | P2 | `fun.js`, `rythme.js` | `saveCalibration({ calAmp })` sans `cameraKey`/`quality`/`schemaVersion` (incohérent avec Challenge) → la migration crée une calib sans caméra, la revalidation (P0-3) sera impossible. Utiliser l'API `writeCalibration()`. |
| P2-3 | P2 | `challenge.js`, `fun.js`, `rythme.js` | Pas de **watchdog de fin de run** : `remain <= 0` n'est testé que dans la boucle rVFC/RAF → si le flux vidéo se fige (caméra, perte de frame), le run ne se termine **jamais** et le timer fige. |
| P2-4 | P2 | `fun.js` | Détection Fun sur landmarks **bruts** (pas de lissage) → micro-tremblements = faux types de mouvement / bruit de score. Le `counter` a déjà un OneEuro ; la détection Fun non. |
| P2-5 | P2 | `rythme.js` | `paintRec(..., fps: 60)` **en dur** → l'avertissement FPS enregistré ne fonctionne jamais en Rythmé. |
| P2-6 | P2 | `challenge.js` | La calibration Challenge tourne avec `counter.speed = session.speed` (minInterval 90/80 ms si Rapide/Turbo) → moins robuste que `standard` (utilisé par Fun/Rythmé). Forcer `standard` en calibration. |
| P2-7 | P2 | `state.js`, `challenge.js` | `state.data.isCalibrated` et `session.calibrationOk` ne sont jamais relus (état mort). |
| P2-8 | P2 | `video.js` | `frameRate: { ideal: 60 }` en caméra : l'inférence est plafonnée à 24 Hz (pose-scheduler) et l'enregistrement à 30 fps → 60 fps inutile, chauffe la batterie et peut réduire la résolution sur petits appareils. Passer à 30. |

---

## 2. Corrections P0 — détaillées

### P0-1 — Horloge mélangée dans le timeout de calibration

**Fichiers** : `modules/challenge.js`, `modules/fun.js`, `modules/rythme.js`

**Cause** : `calStart = Date.now()` mais `t` (callback `step(t)` de `requestVideoFrameCallback`/`requestAnimationFrame`) est un `DOMHighResTimeStamp` basé sur `performance.now()`. `t - calStart` est donc toujours très négatif et la condition `t - calStart > 12000` ne passe jamais.

**Correction** (dans les 3 modes) :
1. Remplacer `calStart = Date.now();` par `calStart = performance.now();` (les 2 occurrences : dans `enterCalibration`/`enterFunCalibration`/`enterRythmeCalibration` **et** dans le `setTimeout` de relance après échec).
2. Ne pas toucher à la condition `t - calStart > 12000` (elle devient correcte).

**Vérification** : après correction, ne plus bouger pendant 13 s en calibration → le message « Aucun mouvement détecté. Répète les fa’arapu plus amples. » doit apparaître et la calibration se relancer. Test E2E possible : injecter des landmarks puis ne plus en injecter, attendre 14 s, vérifier `#cal-status`.

---

### P0-2 — `counter.metrics()` mélange les horloges → cadence moyenne fausse

**Fichiers** : `modules/challenge.js`, `modules/rythme.js`, `modules/modes.js`

**Cause** : `counter.t0` est posé dans `push(t, …)` avec `t` = timestamp rVFC (perf-based). `finishRun()`/`finishRythme()` appellent `counter.metrics(Date.now())` → `dur = (Date.now() - t0)/1000` ≈ 1,7×10⁹ s → `avg = count / dur` ≈ 0.

**Correction** :
1. `challenge.js` (finishRun) : `const m = counter.metrics(Date.now());` → `const m = counter.metrics(performance.now());`
2. `rythme.js` (finishRythme) : idem.
3. `modes.js` : documenter dans `metrics(now)` que `now` doit être **la même horloge que `push()`** (performance.now). Ajouter une garde de sécurité : `const dur = Math.max(1, (now - this.t0) / 1000);` reste correct car maintenant la même horloge.

**Vérification** : sur un run synthétique de 15 s avec ~2 tours/s, l'écran Résultat doit afficher une cadence moyenne ≈ 2.0 tours/s (et `history` stocke la bonne valeur). Ajouter une assertion dans `tests/test-back-full.py` : après un run, `#result-cadence` doit matcher `^\d+\.\d tours/s$` avec une valeur dans [0.1, 10].

---

### P0-3 — Revalidation de calibration jamais branchée (flip caméra)

**Fichiers** : `modules/challenge.js`, `modules/fun.js`, `modules/rythme.js`, `modules/calibration.js`

**État** : `isCalibrationValidForCamera(cal, cam)` existe et est testé (`tests/test-calibration.js`), mais aucun appel dans l'app.

**Correction** :
1. Importer dans `challenge.js`, `fun.js`, `rythme.js` : `import { cameraKey, isCalibrationValidForCamera } from './calibration.js';` et `getCameraState` depuis `./video.js` (déjà importé dans challenge ; à ajouter dans fun/rythme).
2. Créer un helper partagé (par ex. dans `calibration.js`) :
   ```js
   export function needsRecalibration() {
     const cal = getCalibration();
     if (!cal) return true;                       // jamais calibré
     const cam = { facingMode: camState.facing, videoWidth: camState.videoWidth, videoHeight: camState.videoHeight };
     return !isCalibrationValidForCamera(cal, cam);
   }
   ```
   (avec l'état caméra lu via `getCameraState()`).
3. Aux points d'entrée du flux :
   - `challenge.js` `onLancer()` : si calib existe **mais invalide pour la caméra courante** → afficher la launch-sheet avec l'option Recalibrer mise en avant (ou, plus simple et plus sûr : `enterCalibration()` directement avec un toast « Caméra changée — recalibration nécessaire »).
   - `fun.js` (handler `#fun-cta`) et `rythme.js` (`onRythmeLancer`) : si `getCalibration()` existe mais invalide → `enterCalibration()` au lieu du départ direct.
   - `cal-skip` des 3 modes : idem (skip autorisé seulement si calib valide).
4. Quand la caméra est flippée **pendant la calibration** (`#cal-flip`) : ne rien changer à l'écran (on est déjà en train de calibrer), mais si l'utilisateur **quitte sans re-calibrer**, le point 3 s'appliquera au prochain lancement.

**Vérification** : flip en calibration, Back, relancer → la calibration doit se relancer (pas de départ direct). Test unitaire possible : `needsRecalibration()` avec caméra courante simulée.

---

### P0-4 — Miroir non appliqué au canvas magique créé après `applyMirror()`

**Fichiers** : `modules/video.js`, `modules/challenge.js`, `modules/fun.js`, `modules/rythme.js`

**Cause** : `applyMirror()` applique `scaleX(-1)` en inline sur la vidéo et sur les canvas **présents** dans `#cal-video-host` / `#run-stage` **au moment de l'ouverture de la caméra**. Le canvas `#magic-canvas` est créé plus tard (au start du run) → pas de transform → particules non reflétées alors que la vidéo l'est.

**Correction (propre, par classe CSS)** :
1. Dans `video.js`, réécrire `applyMirror()` pour basculer une **classe sur les conteneurs** au lieu de styles inline par canvas :
   ```js
   function applyMirror() {
     try {
       video.style.transform = mirror ? 'scaleX(-1)' : '';
       const hosts = [...document.querySelectorAll('#cal-video-host, #run-stage')];
       hosts.forEach((h) => h.classList.toggle('mirrored', mirror));
     } catch { /* ignore */ }
   }
   ```
2. Ajouter la règle CSS (dans `styles/` — p. ex. `components.css` ou `feature5.css`) :
   ```css
   #cal-video-host.mirrored canvas,
   #run-stage.mirrored canvas { transform: scaleX(-1); }
   ```
3. S'assurer que les anciens styles inline (s'il y en a) ne gênent pas : la classe gagne (elle est appliquée en plus ; pour être sûr, retirer aussi le réglage inline des canvas dans l'ancien code — c'est ce que fait la nouvelle version).
4. Rappeler `applyMirror()` (l'exporter si besoin) après chaque réattachement : `attachVideoToStage()` des 3 modes, et après création du canvas magique dans `setupMagicLive()` (challenge/rythme) et `startFunRun()` (fun).

**Vérification** : caméra frontale (flip en calibration), lancer un run Fun → les émojis magiques doivent suivre les mains **du même côté visuel** que le squelette/vidéo. Ajouter une assertion E2E possible : en front, `#magic-canvas` (ou son conteneur `#run-stage`) doit avoir la classe `mirrored` quand `getCameraState().mirror` est vrai.

---

### P0-5 — Surface magique calculée trop tôt / jamais recalculée

**Fichiers** : `modules/fun.js`, `modules/challenge.js`, `modules/rythme.js`, `modules/magic.js`

**Correction** :
1. Dans `updateMagicSurface()` (3 modes), ne plus abandonner si `!video.videoWidth` : stocker un flag `magic.surfaceReady` (voir ci-dessous) et **réessayer au tick suivant**.
2. Dans `magic.js`, ajouter :
   ```js
   get hasTransform() { return !!this._transform; }
   ```
3. Dans `tickRun`/`tickFun`/`tickRythme` : en tête de tick, si `video.videoWidth > 0 && !magic.hasTransform` → appeler `updateMagicSurface()`. (Une fois posé, on ne le recalcule pas à chaque frame : pas de `getBoundingClientRect` en boucle.)
4. Ajouter un écouteur `video.addEventListener('loadedmetadata', ...)` et `window.addEventListener('resize', ...)` qui rappellent `updateMagicSurface()` **et** `magic.resize()` (lié à P1-5).

**Vérification** : sur un appareil lent, le run Fun immédiatement après GO → les particules naissent sur les mains dès la 1re seconde, pas décalées.

---

### P0-6 — Libellé en dur dans la vidéo enregistrée

**Fichiers** : `modules/video.js` (`paintRec`), `modules/challenge.js`, `modules/fun.js`, `modules/rythme.js`

**Correction** :
1. `paintRec({ landmarks, count, startAt, duration, fps, label = "FA'ARAPU" })` ; remplacer la ligne dure `ctx.fillText("FA'ARAPU", W / 2, 108);` par `ctx.fillText(label, W / 2, 108);`.
2. Appels :
   - `challenge.js` : inchangé (défaut `FA'ARAPU`).
   - `fun.js` : `paintRec({ ..., label: 'PTS FUN' })`.
   - `rythme.js` : `paintRec({ ..., label: "FA'ARAPU · Rythmé", fps: <vrai fps> })` (voir P2-5 pour le fps).

**Vérification** : E2E — télécharger le replay Fun, lire le canvas (ou vérifier le label en ouvrant le blob dans un `video` + capture d'écran pixel).

---

## 3. Corrections P1 — Mode Fun & effets magiques (demande principale)

### 3.1 — Étendre la détection des types de mouvement (fun.js)

**Objectif** : réagir à la **tête, aux hanches, aux genoux, aux bras, aux mains, aux jambes** et scorer ces mouvements.

**Refactorer `detectMoveTypes(lm, torso, t)`** pour retourner `{ types, speeds }` où `speeds` = Map `index → vitesse (unités/s normalisées par le torse)` :

```js
const MOVE_JOINTS = {
  tete:   { idx: [0],                    thr: 0.55 },
  bassin: { idx: [23, 24],               thr: 0.50 },
  bras:   { idx: [13, 14, 15, 16],       thr: 0.45 },
  mains:  { idx: [15, 16],               thr: 0.55 },
  genoux: { idx: [25, 26],               thr: 0.45 },
  jambes: { idx: [27, 28],               thr: 0.50 }
};
```

- Garder la vélocité normalisée par le torse et par `dt` réel (déjà en place, indépendante du FPS).
- Un type est actif si `sum(vélocités de ses joints) > thr`.
- Retourner aussi `speeds` (toutes les vélocités par index) pour ancrer les effets sur le joint le plus rapide.

**Étendre `MOVE_TYPES`** :
```js
const MOVE_TYPES = {
  bassin:  { id: 'bassin',  label: 'Fa’arapu', base: 10 },
  tete:    { id: 'tete',    label: 'Tête',      base: 12 },
  bras:    { id: 'bras',    label: 'Bras',      base: 15 },
  mains:   { id: 'mains',   label: 'Mains',     base: 12 },
  genoux:  { id: 'genoux',  label: 'Genoux',    base: 13 },
  jambes:  { id: 'jambes',  label: 'Jambes',    base: 15 },
  combine: { id: 'combine', label: 'Combinaison', base: 25 }
};
```
- `scoreEvent` reste inchangé (base + riff + cadence + variété + défi + boost).
- Avec 6 types possibles, la variété peut atteindre 6 → **ajouter un palier** `varietyCount >= 5 → varMult 3.0` (optionnel mais cohérent).

**Ajouter un défi « jambes »** (optionnel, cohérent avec la demande) :
```js
{ id: 'jambes', label: 'Fais bouger tes jambes !', mult: 1.5, type: 'simple', need: 4, target: 'jambes' }
```
et le cas `case 'jambes': return types.has('jambes') ? 1 : 0;` dans `challengeProgress`.

### 3.2 — Réparer `fun.activeTypes` (fonctionnalité morte)

**Fichier** : `modules/fun.js`

Dans `tickFun`, après `const types = detectMoveTypes(...)`, alimenter une fenêtre glissante :
```js
fun.activeTypes = new Set([...fun.activeTypes, ...types]);
// purge des types inactifs après ~500 ms sans activité
```
Implémentation simple : garder `fun.typeActiveUntil = { type: timestamp }` ; à chaque tick, ne conserver que les types dont `now - dernier tick actif < 500 ms`. Le bloc « Accélération → traînée » (`sig.deg <= 35 && fun.activeTypes.size >= 2`) redeviendra fonctionnel.

### 3.3 — Enrichir les déclencheurs magiques (magic.js) — SPEC

**Fichier** : `modules/magic.js` (`processLandmarks`, `trail`, nouveau `dust`).

**Pré-requis (robustesse FPS)** : `processLandmarks` travaille actuellement en **seuil par frame** (0.012 etc.), ce qui dépend du FPS d'inférence. **Normaliser par le temps** comme dans `detectMoveTypes` : mémoriser `this._procT = performance.now()` et diviser les déplacements par `dt` (borné 8–240 ms) → vitesses en unités/s. C'est important pour rester cohérent avec la tolérance FPS déjà prouvée (test-fun-fps-e2e).

**Déclencheurs à implémenter (tous conditionnés à `this.enabled`) :**

| Zone | Landmarks | Condition (unités/s normalisées) | Effet |
|------|-----------|----------------------------------|-------|
| Tête | 0 (nez) | `vitesse > 0.55` | `trail(nose, 2)` — étincelles autour de la tête |
| Hanches | 23, 24 | changement de signe de `vx` (existant) | `hipJet(midHip)` — conservé |
| Hanches (suite) | 23, 24 | `|vitesse| > 0.9` continu | `hipJet(midHip)` — jet quand on roule fort |
| Épaules | 11, 12 | `vitesse > 0.8` | `trail(épaule, 1)` |
| Coudes | 13, 14 | `vitesse > 0.45` | `trail(coude, 1)` — **poussière des bras** |
| Poignets | 15, 16 | `vitesse > 0.5` | `trail(poignet, 1)` — conservé |
| Genoux | 25, 26 | `vitesse > 0.45` | `trail(genou, 1)` — **poussière des jambes** |
| Chevilles | 27, 28 | `vitesse > 0.5` | `trail(cheville, 2)` — **poussière des jambes renforcée** |
| Claquement | 15/16 (+repli 19/20) | voir 3.4 | `clapExplosion(milieu)` |

**Poussière magique bras + jambes** : ajouter une méthode dédiée qui spawn sur **plusieurs** joints en une frame (au lieu d'un seul point) :
```js
/** Poussière d'étoiles le long des bras et des jambes (joints en mouvement). */
dust(points) {  // points = [{x, y}...] en coords normalisées
  if (!this.enabled || !this.canvas || !points?.length) return;
  const pack = PACKS[this.currentPack] || PACKS.etoiles;
  const per = this.funBoost ? 2 : 1;
  for (const pt of points) {
    for (let i = 0; i < per; i++) {
      if (this.particles.length >= MAX_PARTICLES) break;
      const p = new MagicParticle(pt.x, pt.y, pack.emojis[Math.floor(Math.random() * pack.emojis.length)], { scale: 0.6 });
      p.vx = (Math.random() - 0.5) * 4;
      p.vy = (Math.random() - 0.5) * 3 - 0.5;   // flottement léger
      p.lifetime = 450 + Math.random() * 250;
      this.particles.push(p);
    }
  }
}
```
- Dans `processLandmarks`, accumuler les joints « bras » (coudes/poignets) et « jambes » (genoux/chevilles) dont la vitesse dépasse le seuil, puis **une seule fois par frame** : `this.dust([...jointsBras, ...jointsJambes].map(j => ({ x: lm[j].x, y: lm[j].y })))`.
- Ne pas dépasser le cap `MAX_PARTICLES` (déjà géré).

**Vitesse de déplacement entre frames** : réutiliser le pattern `_prevLw/_prevRw` existant en le généralisant avec une table `this._prev = {}` indexée par `index` de joint.

### 3.4 — Claquement de mains robuste

**Fichier** : `modules/magic.js`

Remplacer la détection actuelle (distance absolue `0.09`) par une détection **normalisée + vitesse de rapprochement** :

```js
// largeur des épaules (normalise la distance indépendamment de la distance à la caméra)
const shw = Math.hypot(ls.x - rs.x, ls.y - rs.y) || 1e-3;
// poignets prioritaires, repli petit doigt
const handL = (lw && lw.visibility > 0.4) ? lw : li;
const handR = (rw && rw.visibility > 0.4) ? rw : ri;
if (handL && handR) {
  const distN = Math.hypot(handL.x - handR.x, handL.y - handR.y) / shw;  // normalisé
  if (this._prevClapDistN !== undefined) {
    const closing = this._prevClapDistN - distN;              // rapprochement/frame
    const dt = Math.max((now - this._lastClapT || 16) / 1000, 0.016);
    const closingSpeed = closing / dt;                        // unités/s
    if (distN < 0.45 && closingSpeed > 0.35 && (now - (this._lastClapT || 0)) > 300) {
      this.clapExplosion({ x: midX, y: midY });
      this._lastClapT = now;
    }
  }
  this._prevClapDistN = distN;
}
```

**Vérification (tests)** : écrire `tests/test-magic-triggers.js` (pur, sans DOM en stubbant `magic.canvas`) :
- 2 mains qui s'approchent vite (distN 0.8 → 0.3 en 30 ms) → `clapExplosion` appelé, `_lastClapT` posé.
- 2 mains proches mais lentes → **pas** de clap (pas de faux positif).
- Debounce : 2 claps en 100 ms → 1 seul.
- trail sur genoux/chevilles avec séquence de landmarks en mouvement → particules créées.
- `dust()` : plusieurs joints → particules créées, cap 200 respecté.

### 3.5 — Ancrage des effets sur le joint le plus rapide

**Fichier** : `modules/fun.js` (tickFun)

Remplacer l'ancre actuelle `lm[types.has('bassin') ? 23 : types.has('tete') ? 0 : 15]` par l'ancre **au joint le plus rapide** parmi `speeds` retourné par `detectMoveTypes` :
```js
const fastest = [...speeds.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 23;
const anchor = lm[fastest];
```
`magic.trigger(anchor, intensity)` et `explosionAtNormalized` (dizaine) utilisent cette ancre.

---

## 4. Corrections P2 — précision calibration / caméra / robustesse

### P2-1 — Cases de calibration UI jamais vertes
- `challenge.js` : alimenter `checks.still` réellement (cf. ci-dessous) ou supprimer `data-check="still"` de la vue.
- `rythme.js` : `renderChecks()` force tout à false → le supprimer et le remplacer par la vraie logique de `tickCal` (copier le modèle de `challenge.js` : toggler `pose`, `angle`, `frame`, `light` à chaque frame).
- **Définition de `still`** (optionnel mais utile à la précision) : la position du torse (milieu épaules) varie de moins de ~1,5 % de la largeur d'image sur 500 ms → OK. Sinon retirer la case.

### P2-2 — Calibration cohérente (schemaVersion 2) dans les 3 modes
- `fun.js` et `rythme.js` : remplacer `saveCalibration({ calAmp: counter.calAmp })` par le bloc complet de Challenge (schemaVersion 2, quality = conf moyenne des cycles, cameraKey, facingMode, videoWidth, videoHeight, modelVersion). Factoriser éventuellement dans `calibration.js` une fonction `writeCalibrationFromCounter(counter, getCameraState)`.

### P2-3 — Watchdog de fin de run
- Dans `startRun`/`startFunRun`/`startRythmeRun` : lancer un `setInterval` 250 ms :
  ```js
  watchdog = setInterval(() => {
    if (Date.now() - startAt >= duration) finishRun();   // finish* est idempotent (P1.D)
  }, 250);
  ```
  et le nettoyer dans `stopRunLoop`/`stopFunLoop`/`stopRythmeLoop` ET dans les `router.onBack('run')`.
- Ne **jamais** appeler `finishRun` deux fois (les gardes `runFinishing`/`funFinishing` existent déjà).

### P2-4 — Lissage des landmarks pour la détection Fun
- Réutiliser la classe `OneEuro` de `modes.js` (l'exporter) ou une EMA simple : lisser `x,y` des ~14 joints utilisés par `detectMoveTypes` (0, 11–16, 23–28) avec `OneEuro(1, 0.007)` par coordonnée, mis à jour avec `t` (performance).
- Garder la détection **indépendante du FPS** (division par dt réel — déjà en place).

### P2-5 — fps réel en Rythmé
- Ajouter `rythme.fpsWindow` (copie de `getFps` de challenge) et passer le vrai `fps` à `paintRec`.

### P2-6 — Profil de calibration standard
- `challenge.js` : `counter.speed = 'standard'` dans `enterCalibration` (comme Fun/Rythmé), et re-appliquer `counter.speed = session.speed` dans `startRun`.

### P2-7 — État mort
- `challenge.js` : mettre à jour `state.data.isCalibrated` (via `state.set({ isCalibrated: true })`) après calibration réussie et `false` après `clearCalibration`/purge ; `session.calibrationOk` → supprimer ou re-lire à l'entrée du flux.

### P2-8 — frameRate 30 (perf batterie)
- `video.js` : `frameRate: { ideal: 30 }` (l'inférence reste plafonnée à 24 Hz par le scheduler).

### Précision de calibration — améliorations recommandées (bonus)
1. **Rejeter les cycles de faible confiance** : en `learning`, ne compter un cycle que si `conf >= 0.6` (le `conf` est déjà calculé dans `Counter.push()`). Sinon continuer d'attendre (progress n'augmente pas).
2. **Guidage distance caméra** : ajouter un check « taille du corps » — si `torso` (en pixels ≈ `Math.hypot(épaule milieu - hanche milieu)` × hauteur image) < 12 % de la hauteur de frame → message « Rapproche-toi de la caméra » ; le blocage est désactivable en Fun.
3. **Feedback amplitude live** : afficher l'amplitude courante (barre) pendant la calibration pour que l'utilisateur reproduise le même geste 3× (cohérence de la médiane).
4. **Médiane sur 5 cycles** (au lieu de 3) pour une meilleure stabilité, avec un minimum de 3 valides.

---

## 5. Tests

### 5.1 — Tests existants à garder verts
```
npm run test:unit          # unitaires JS (doit rester vert)
npm run test:py            # audit exports/CSS/version/boot
npm run test:e2e           # E2E headless (serveur local requis, voir tests/*.py)
```

### 5.2 — Nouveaux tests à écrire
| Test | Cible | Ce qu'il vérifie |
|------|-------|------------------|
| `tests/test-magic-triggers.js` | magic.js | clap robuste (vite → oui, lent → non, debounce), trail genoux/chevilles/coudes, `dust()` multi-joints, cap 200. |
| `tests/test-fun-move-types.js` | fun.js (extraire `detectMoveTypes` en export pur) | types détectés pour trajectoires synthétiques (tête/bassin/bras/genoux/jambes/mains), seuils, indépendance FPS (dt 15/30/60 fps → mêmes types). |
| `tests/test-calibration-timeout.js` | (extraire le calcul de timeout en fonction pure) | `t - calStart > 12000` avec horloges cohérentes ; le bug P0-1 est couvert. |
| Assertion dans `test-back-full.py` | challenge/rythme | après run synthétique, `#result-cadence` ≈ valeur attendue (couvre P0-2). |
| Assertion E2E (ou unit) | video.js | `paintRec` avec `label` personnalisé écrit le bon texte sur le canvas d'enregistrement (couvre P0-6). |

### 5.3 — Validation manuelle finale (device)
1. Calibration : ne pas bouger 13 s → message + relance (P0-1).
2. Run Challenge 15 s (sprint) : résultat cadence moyenne cohérente avec le compteur (P0-2).
3. Flip caméra front → quitter → relancer : recalibration proposée (P0-3).
4. Run Fun caméra frontale : émojis alignés avec les mains reflétées (P0-4).
5. Fun : tête, bras, genoux, jambes, mains déclenchent des effets ; clap franc = explosion ; mains proches sans clap = rien ; poussière sur les jambes visible quand on lève les genoux (P1).
6. Replay Fun : label « PTS FUN » (P0-6) ; replay Rythmé : musique audible (non régressé).

---

## 6. Ordre d'exécution recommandé par l'agent

1. **Sprint 1 — P0** : P0-1, P0-2, P0-3, P0-4, P0-5, P0-6 → `npm run test:unit` + `npm run test:py`.
2. **Sprint 2 — Fun/effets** : 3.1 (détection étendue + MOVE_TYPES), 3.2 (activeTypes), 3.3 (processLandmarks + `dust`), 3.4 (clap), 3.5 (ancre) → nouveaux tests `test-magic-triggers.js`, `test-fun-move-types.js` → `npm run test:unit`.
3. **Sprint 3 — P2** : P2-1…P2-8 + précision calibration bonus → `npm run test:unit` + `npm run test:py`.
4. **Sprint 4 — E2E** : `npm run test:e2e` (serveur local) + validation device (5.3).

## 7. Contraintes de style
- ESM, pas de dépendance nouvelle, pas de bibliothèque externe.
- Commentaires en français, cohérents avec le style existant (`/* ---------- ... ---------- */`).
- Ne pas toucher au système de particules `MagicParticle` sauf pour `dust` (ajout).
- Chaque correction doit rester **FPS-indépendante** (tolérance 1 % du test-fun-fps-e2e) : toujours diviser par `dt` réel, jamais compter des frames.
