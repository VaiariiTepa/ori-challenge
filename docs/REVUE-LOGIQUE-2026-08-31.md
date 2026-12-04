# REVUE DE LOGIQUE — 2026-08-31

> **Archive datée.** Ce document décrit une revue antérieure. Pour les défauts ouverts, les correctifs actuels et les tests réellement exécutés, lire [STATUS.md](STATUS.md). Les mentions de clôture ci-dessous restent limitées à leur date et à leur périmètre.

> **Mode d'analyse : lecture du code uniquement.** Aucune exécution sur
> appareil, aucun relevé de test automatisé. Tout ce qui suit est déduit du
> source (`modules/`, `build.js`, `tools/camera-geom.js`) relu à la main.
> Ce document complète `AUDIT-CAMERA-POSE.md`, qui reste la référence pour le
> pipeline caméra : il ne le remplace pas et ne rouvre aucune de ses anomalies.
>
> Ce que ce document apporte : **ce qu'une liste d'anomalies fermées ne peut
> pas voir.** Les 31 anomalies de l'audit étaient des défauts identifiables
> dans le code. Ce qui suit, ce sont des *choix de conception* dont on ne
> connaît l'effet qu'avec de vrais danseurs — plus deux défauts de logique
> trouvés en lisant.

---

## ⚡ Mise à jour du 2026-08-31 (même journée) — correctifs appliqués

> Appliqué après rédaction de la revue, sur décision du propriétaire. Les
> sections 1 à 5 ci-dessous décrivent l'état AVANT ces correctifs ; le présent
> encart fait foi pour l'état APRÈS.

### Ce qui est corrigé (commit du jour)

- **P1-1 — FERMÉ.** `challenge.js` : mesure de lumière indisponible →
  `checks.light = true` (ne bloque plus la calibration), et le seuil passe par
  `isLightOk()` (`calibration.js`) au lieu du test inline — Challenge utilise
  désormais la même source de vérité que Fun/Rythmé. L'unification P1-10 est
  réelle pour la lumière.
- **P1-2 — INSTRUMENTÉ.** `modes.js Counter` : `this.rejected =
  { amplitude, interval }`, incrémenté à chaque passage armé mais refusé ;
  exposé dans `metrics().rejected` et dans l'overlay `?debug=camera`
  (`camera-debug.js`, ligne « compteur : N tours · rejets amp X / intervalle
  Y »). Un écart de comptage n'est plus une opinion : l'overlay dit pourquoi.
- **Trou de couverture (§3) — COMBLÉ.** `tests/test-counter-synth.js`
  (nouveau, 18 assertions, branché dans `npm test` et `test:unit`) : banc
  synthétique qui pousse `A·sin(2πft) + B·sin(4πft+φ)` dans `Counter.push()`
  à 24 Hz, avec calibration fidèle au flux applicatif (phase learning →
  médiane → reset → run).

### Ce que le banc synthétique a tranché

- **P1-3 (double comptage) — NON CONFIRMÉ.** 12 configurations
  (b/a ∈ {0.5, 1, 1.5} × φ ∈ {0, π/2, π, 3π/2}) à 3 Hz, harmonique jusqu'à
  ~58 % : **zéro double comptage**. Le comptage suit la fréquence de 1 à 6 Hz
  à ±1 tour près sur 12 s, sur les trois profils (standard 2 Hz, rapide 4 Hz,
  turbo 6 Hz). L'hystérésis tient l'harmonique 2 — le mix 0.72/0.28 n'est pas
  disculpé pour autant sur un vrai danseur (signal non sinusoïdal), mais le
  scénario qui l'aurait discrédité ne se produit pas.
- **P2-4 (fenêtre de démarrage) — QUANTIFIÉ.** Premier comptage mesuré à
  ~460 ms à 3 Hz ; total sur 12 s : 35/36 tours (−3 %). Réel mais marginal
  hors « Cadence max ».
- **Découverte nouvelle — gain du OneEuro.** Le p2p filtré vaut environ
  55 % (1 Hz), 27 % (2 Hz), 11 % (4 Hz) du p2p brut : le filtre atténue
  fortement en haut de la plage. **Sans conséquence pour le compteur** (calAmp
  est auto-calibré sur le signal filtré, tout est cohérent), mais toute
  analyse « amplitude brute vs seuils » doit passer par le filtré. Le banc
  normalise d'ailleurs son stimulus sur le p2p filtré pour cette raison.
- **Frontière minAmp rendue visible.** Le balayage d'amplitude montre que la
  zone « arme l'hystérésis mais refuse le tour » est étroite (~47–50 % de
  l'amplitude calibrée en standard). C'est exactement la mesure que
  l'instrumentation P1-2 expose désormais en session réelle.

### Reste ouvert (inchangé)

- P2-5 (`MIN_BODY_PX`), P3-6 (division par `spanY`, dormante), P3-7
  (triplication des boucles de tick — cause racine de la divergence P1-1),
  P3-8 (`prewarmModel`), et la validation terrain `?debug=camera` (seul
  ouvert du plan général).

---

## 0. Verdict en une phrase

**Le projet est bien construit, mieux documenté que la moyenne, et son cœur
algorithmique est sain. Mais la seule chose qui compte — est-ce que le chiffre
affiché est juste ? — n'est garantie par rien d'autre que de l'intuition, et
le composant qui la produit n'a aucune couverture de test.**

---

## 1. Ce qui est solide (vraiment)

Relu ligne à ligne, sans complaisance :

- **`Counter` + OneEuro + détrend + hystérésis** (`modes.js:66-205`).
  OneEuro est correctement formulé, `dt` est planché à 1/240 (division par
  zéro impossible), le détrend par moyenne glissante 550 ms suivi d'un lowpass
  12 Hz est une façon propre d'obtenir un passe-bande, et le seuil adaptatif
  d'hystérésis est la bonne approche. Rien à réécrire.
- **`summarizeCalibrationCycles()`** (`calibration.js:19-61`). Médiane + MAD,
  tolérance `max(mediane×0.18, MAD×3.5)`, rejet des outliers, contrôle de
  dispersion. C'est statistiquement défendable et c'est le bon choix pour ne
  pas laisser un mouvement parasite déplacer le seuil.
- **`PoseScheduler`** (`pose-scheduler.js`). Une seule inférence en vol, cap
  Hz, régulateur thermique avec hystérésis en *temps* (et non en comptage
  d'échantillons — c'est le bon réflexe), métriques p50/p95. Bien pensé.
- **`PoseWorkerClient`** (`pose-worker-client.js`). Token par frame, timeout
  250 ms, `_timedOutTokens` pour absorber les résultats tardifs, ACK `closed`
  avant `terminate()`, `ImageBitmap` transférée. Les quatre pièges classiques
  du worker MediaPipe sont traités. Le circuit-breaker worker → main-thread est
  maintenant *effectif* (`fallbackToMainThread` charge réellement le landmarker
  de repli) : l'ancien comportement, qui mettait `workerClient = null` sans
  jamais charger le remplaçant, était un vrai piège à session morte.
- **La réconciliation des repères** (`transform.js:52-80`,
  `video.js:1115-1130`). `visibleSourceRect()` / `currentVisibleView()` est la
  bonne abstraction, et le repli `view = null` vers la source entière garantit
  la non-régression. C'était le défaut structurel n°1 ; il est réglé proprement.
- **Géométrie vérifiée, pas supposée.** `node tools/camera-geom.js` confirme
  que le rognage est **toujours horizontal** sur les cibles réelles
  (18–20 % de la largeur sur iPhone 9:19.5 / Android 9:20, 0 % en hauteur), et
  que `contain` sur webcam paysage letterboxe sans rognage (`spanX = spanY = 1`
  après clamp). La couche géométrique tient.
- **Build déterministe.** `node build.js` relancé → cache `v287ae2dbcc`
  inchangé, `sw.js` / `index.html` / `app.css` non modifiés. L'idempotence est
  réelle, pas seulement revendiquée.
- **Router** (`router.js`). Pile d'écrans, écrans transitoires, back matériel,
  entrée absorbante, focus + annonces ARIA. Du travail sérieux.
- **Confidentialité.** Zéro réseau, zéro télémétrie, tout local. C'est rare et
  ça se voit dans le code, pas seulement dans les intentions.

---

## 2. Défauts trouvés à la lecture

### P1-1 · Challenge bloque la calibration sur une mesure de lumière qu'il n'obtient peut-être jamais

`modules/challenge.js:60` — `checks` démarre avec `light: false`.

`modules/challenge.js:454-463` — `checks.light` n'est **mis à jour que si
`estimateLightLevel()` renvoie un objet**. Si la mesure échoue (retour `null`),
la variable conserve sa valeur précédente.

`modules/challenge.js:532` — `if (!checks.light) { setStatus('Lumière
insuffisante…'); return; }` : blocage **dur** de toute la calibration.

Pendant ce temps, Fun et Rythmé font exactement l'inverse :

- `fun.js:396` et `rythme.js:471` — `else base.light = true;` (échec de mesure
  → on ne bloque pas) ;
- `fun.js:445` et `rythme.js:518` — `light: base.light !== false,` (garde
  supplémentaire : `undefined` compte comme vrai).

**Conséquence.** Si `getImageData` échoue sur l'appareil (contexte
`willReadFrequently` refusé, mémoire sous pression, politique de canvas
restrictive), Challenge affiche « Lumière insuffisante ou contre-jour » et ne
calibrera **jamais**, alors que Fun et Rythmé fonctionnent normalement. Le
message est faux, la cause est invisible, il n'y a aucune sortie de secours.

C'est d'autant plus dommage que P1-10 (`calibration.js:201-230`) avait
justement pour objet d'unifier les préconditions des 3 modes. L'unification a
été faite dans Fun/Rythmé ; **Challenge garde sa propre logique et n'utilise ni
`baseCalibrationChecks()` ni `isLightOk()`**. La divergence est donc exactement
celle que le correctif prétendait supprimer.

**Correctif** — trois lignes, aligner Challenge sur les deux autres :

```js
if (lightInfo) { checks.light = lightInfo.mean >= 35 && lightInfo.clipped < 0.35; … }
else checks.light = true;   // mesure indisponible → ne pas bloquer
```

Détail annexe : `estimateLightLevel()` crée un `<canvas>` **à chaque appel**
(`video.js:1148`), soit ~24 éléments par calibration de 12 s. Un canvas
réutilisé en variable de module coûte moins cher et supprime un appel système
par échantillon.

### P1-2 · Le compteur s'arrête net quand l'amplitude décroît — sans le dire

`modes.js:147-148` :

```js
const adaptive = learning ? Math.max(0.006, p2p * 0.22) : Math.max(0.006, this.calAmp * profile.thresholdFactor);
const minAmp   = learning ? 0.025 : this.calAmp * profile.ampFactor;
```

`calAmp` est fixé une fois à la calibration et ne bouge plus. Le mode
« relatif » (seuil dérivé de `p2p` courant) n'est activé que par
`learning = true`, c'est-à-dire **uniquement en calibration**
(`challenge.js:598` passe `true`, `challenge.js:743` passe `false`).

En run, `ampFactor` vaut 0.52 en `standard` (`modes.js:53`) : **un cycle dont
l'amplitude descend sous 52 % de l'amplitude calibrée n'est pas compté.**

**Conséquence.** Sur un run d'Endurance (60 s), la fatigue fait mécaniquement
baisser l'amplitude. Passé un certain point, le compteur se tait. Rien ne
l'indique : l'écran continue d'afficher le score, la boucle tourne, le
squelette est dessiné, le timer défile. L'utilisateur voit son score stagner et
conclut qu'il a ralenti — alors qu'il a peut-être continué au même rythme avec
un peu moins d'amplitude.

Pire : **c'est invisible dans les métriques.** `Counter` n'enregistre que les
cycles acceptés (`this.cycles`). Il n'existe aucun compteur de rejets pour
amplitude insuffisante. Le diagnostic `?debug=camera` ne peut donc pas montrer
ce qui est, selon moi, la première cause possible d'erreur de comptage sur le
terrain.

**Correctif** — deux lignes de comptage, une ligne d'affichage :

```js
if (p2p < minAmp) { this.rejected = (this.rejected || 0) + 1; }
```

et exposer `rejected` dans `metrics()` puis dans l'overlay `?debug=camera`.
Sans ça, le premier rapport utilisateur du type « il compte moins que la
réalité » restera non diagnosable.

### P1-3 · Le signal mélange une fondamentale et son harmonique 2

`modes.js:570-571` :

```js
const signalA = (mh.x - ms.x) / torso;   // décalage horizontal hanches/épaules
const signalB = hipw / shw;              // largeur apparente des hanches
```

`modes.js:115` : `raw = 0.72 * A + 0.28 * B`.

Or, pour une rotation de bassin :

- **`signalA` oscille une fois par rotation.** Le centre des hanches part à
  gauche, revient, part à droite, revient : une période = un tour.
- **`signalB` oscille deux fois par rotation.** Les hanches sont larges vues de
  face **et** vues de dos, étroites aux deux profils. Une période = un demi-tour.

Le signal composite porte donc une fondamentale à 0.72 et un harmonique 2 à
0.28 — soit une composante à **~39 % de l'amplitude de la fondamentale**.

Avec une hystérésis simple (arme à `v < −adaptive`, déclenche à
`v > +adaptive`, `modes.js:151-152`), un harmonique 2 à 39 % dessine un
épaulement sur le flanc de montée. Selon la phase relative entre A et B — qui
dépend de la morphologie et du style de danse — cet épaulement peut franchir
le seuil une seconde fois : **deux counts pour une rotation.**

Le garde-fou `minInterval` ne peut pas l'attraper : 80 ms en `turbo`
(`modes.js:55`) autorise 12,5 tours/s. Un double comptage à 5 rotations/s
donne 10 counts/s — largement sous la limite.

**Ce n'est pas démontré, et je ne peux pas le démontrer par la lecture.** C'est
exactement le genre de chose qu'un test sur signal synthétique trancherait en
cinq minutes — et ce test n'existe pas (voir §3).

### P2-4 · Fenêtre de démarrage aveugle

`modes.js:133-144` : `p2p` se calcule sur `this.buf` (fenêtre 1800 ms). Au
premier tick du run, le buffer contient un seul échantillon → `hi = lo` →
`p2p = 0` → la garde `p2p >= minAmp` (`modes.js:155`) échoue.

Il faut ensuite que l'hystérésis s'arme (`v < −adaptive`) avant de pouvoir
déclencher — encore une demi-période.

**Conséquence.** Le premier demi-tour environ n'est pas comptable. Sur un
sprint de 15 s c'est marginal ; sur **Cadence max** (pic mesuré sur 3 s,
`modes.js:61`) c'est une partie non négligeable de la fenêtre de mesure, et le
countdown vient de dire GO.

### P2-5 · `MIN_BODY_PX = 260` est calibré pour la détection, pas pour la mesure

`tools/camera-geom.js` donne l'échelle utile : sur une source 720×1280
redimensionnée vers l'entrée 224×224 du détecteur, un corps occupant 35 % de la
hauteur ne fait plus que **~78 px** côté court.

Le seuil actuel (`challenge.js:64`, `calibration.js:207`) est de 260 px sur une
source de 1280 px de haut, soit **20 % de la hauteur → ~45 px dans le
détecteur**. C'est suffisant pour *détecter* une personne ; c'est très juste
pour *mesurer* la rotation des hanches avec la précision qu'exige une
hystérésis à seuil adaptatif.

Ce n'est pas un bug, c'est un réglage — mais c'est probablement le réglage qui
coûte le plus cher en précision. Une valeur autour de 450 px (≈ 35 % de la
hauteur, ~78 px détecteur) serait plus défendable. À arbitrer contre la
contrainte « il faut pouvoir danser à distance raisonnable ».

### P3-6 · `bodyPx` : division par `spanY` dormante

`modes.js:621` : `const bodyPx = (bodyFrac / spanYNorm) * sourceHeightPx;`

`bodyFrac` est déjà une fraction de la **source**. La multiplier par
`sourceHeightPx` donne directement la hauteur du corps en pixels source ; la
diviser par `spanY` avant la multiplication surévalue d'un facteur `1/spanY`.

**Mais** : `tools/camera-geom.js` montre que `spanY` vaut 1 dans tous les cas
réels (le rognage est horizontal, ou `contain` est clampé à 1). Le défaut est
donc **dormant** — il ne mordrait que sur une source plus haute que 9:19.5,
ce qu'aucun flux caméra courant ne produit. À corriger pour la clarté, pas pour
l'urgence. La quantité réellement pertinente pour MediaPipe est `bodyFrac`
rapporté à 224, puisque le réseau redimensionne la source entière.

### P3-7 · Triplication persistante des boucles de calibration

`challenge.js` (1181) + `rythme.js` (1160) + `fun.js` (1128) = **3 469 lignes**.
`session-core.js` (203 lignes) a bien extrait la plomberie (caméra, boucles
rVFC, countdown, watchdog, FPS) — mais **les boucles de tick elles-mêmes
restent dupliquées ×3**, avec trois jeux de variables globales parallèles :
`calValidFrames` / `stillSince` / `fullBodyOkSince` (Challenge),
`rythFullBodyOkSince` / `rythLowLightSince` (Rythmé),
`funFullBodyOkSince` / `funLowLightSince` (Fun).

La preuve que ça coûte cher est dans le code : chaque correctif P1-03 et P1-10
a dû être appliqué trois fois, **et il en reste une divergence** — c'est le
défaut P1-1 ci-dessus. Tant que les trois boucles ne sont pas une seule
fonction paramétrée par un objet de seuils, chaque évolution coûte ×3 et
diverge.

### P3-8 · `prewarmModel()` charge MediaPipe à chaque lancement

`main.js:363-375` : au splash, `requestIdleCallback` → `import('./modes.js')` →
`loadModel()`. Le WASM et le modèle `lite` sont donc décodés en mémoire **avant
toute autorisation caméra**, à chaque ouverture de l'app — y compris pour
consulter ses statistiques ou son historique.

Sur un Android d'entrée de gamme, c'est un coût mémoire et thermique payé par
tout le monde, tout le temps, pour un bénéfice qui ne profite qu'à ceux qui
lancent une session. À conditionner (session récente ? déjà calibré ? mémoire
disponible ?), ou à réserver aux retours fréquents.

---

## 3. Le trou de couverture

`tests/` : 19 fichiers JS, 2 940 lignes. Sont couverts : `PoseState`,
`PoseScheduler`, `transform`, `summarizeCalibrationCycles`, le worker, la
géométrie caméra, le stockage.

**N'est pas couvert : `Counter.push()` sur un signal oscillant synthétique.**

`test-calibration.js` teste `summarizeCalibrationCycles()` (statistique pure),
pas la boucle de comptage. `test-modes-partial.js` teste `buildSignal()` sur
des poses dégradées (NaN, landmarks manquants) — ce qui est utile mais ne dit
rien de la justesse du comptage.

Autrement dit : **les 2 940 lignes de tests valident tout l'appareillage
autour du comptage, et aucune ne valide le comptage.**

C'est le trou principal, et il est comblable *sans appareil* — ce qui tombe
bien, puisque l'appareil est précisément ce qui manque aujourd'hui. `Counter`
est une classe pure : pas de DOM, pas de caméra, pas de MediaPipe.

---

## 4. Ce que je ferais, dans l'ordre

1. **Un banc de test sur signal synthétique.** Générer
   `A(t) = a·sin(2πft)` et `B(t) = b·sin(4πft + φ)`, pousser dans
   `counter.push()` à 24 Hz, et comparer `counter.count` au nombre de tours
   réellement simulés. Balayer `f` (1→6 Hz), `b/a` (0→0.6), `φ` (0→2π), et les
   trois profils de vitesse.
   Ça répond **en une heure** aux deux seules questions capables de
   discréditer l'application : le double comptage (P1-3) et la fenêtre de
   démarrage (P2-4). Et ça se fait maintenant, sans téléphone.

2. **Instrumenter les rejets** (P1-2). `this.rejected = { amplitude, interval,
   visibility }` dans `Counter`, exposé dans `metrics()` et dans
   `?debug=camera`. Sans ça, un écart de comptage restera une opinion.

3. **Aligner Challenge sur Fun/Rythmé** (P1-1). Trois lignes, et l'unification
   P1-10 devient enfin réelle.

4. **Ensuite seulement**, une session de vérification sur appareil réel avec
   `?debug=camera`, en comptant à la main en parallèle et en notant l'écart.
   C'est cette mesure — et aucune liste d'anomalies — qui dira si le produit
   est juste.

---

## 5. Ce que ce document ne remet pas en cause

- L'architecture générale (ES modules, zéro framework, zéro réseau) est le bon
  choix pour ce produit et tient très bien la charge de fonctionnalités
  atteinte.
- Le cœur algorithmique ne doit pas être réécrit. Il doit être **mesuré**.
- La documentation est d'un niveau rare. Le problème n'est pas « il manque des
  documents », c'est plutôt qu'ils décrivent avec précision l'état du code sans
  pouvoir décrire l'état du produit face à un danseur réel.
