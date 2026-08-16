# UX, Gamification & Rétention — Ori Challenge

> **Date** : 2026-08-15  
> **Version** : v0.3.0  
> **Statut** : Implémenté et validé par les tests de régression

---

## 1. 🎯 Vision & Objectifs Produit

L'objectif de cette refonte d'expérience est de transformer l'entraînement physique de danse tahitienne (*'Ori Tahiti / Fa'arapu*) en une **expérience de jeu gratifiante, sensorielle et fidélisante** (inspirée des codes de l'Arcade et du Rhythm Gaming type *Beat Saber* ou *Just Dance*), tout en conservant une architecture **100% client-side, offline-first et respectueuse de la vie privée (RGPD)**.

---

## 2. 🏗️ Architecture & Nouveaux Modules

### `modules/result-effects.js`
Module dédié centralisant tous les effets sensoriels et visuels de session :
* **`animateScore(target, isDecimal, durationMs)`** : Compteur odomètre animé avec courbe d'accélération/décélération `easeOutCubic`.
* **`renderArcadeRank(sessionData)`** : Déduction et animation du tampon de Grade Arcade.
* **`updateLiveCombo({ count, cadence })`** : Moteur de combo live avec déclenchement des paliers textuels, auras de scène et haptique.
* **`resetLiveCombo()`** : Réinitialisation à chaque début de run ou fin de session.
* **`triggerHaptic(pattern)`** : Abstraction de l'API `navigator.vibrate` avec dégradation silencieuse.

### `modules/stats.js` (enrichi)
* **`arcadeRank(session)`** : Algorithme de calcul du rang arcade en fonction de la cadence, du score et du record battu.

---

## 3. 🔥 Boucle d'Habitude & Rétention (Home)

### A. Badge de Streak Quotidien (`#home-streak-pill`)
* **Calcul** : Basé sur `streak()` dans `stats.js`, découpé strictement dans le fuseau horaire `Pacific/Tahiti` (pour éviter les bugs de changement de jour liés aux fuseaux locaux des utilisateurs).
* **Affichage** :
  * `0 j` : Badge neutre (`var(--surface-raised)`).
  * `≥ 1 j` : Badge illuminé en orange braise (`rgba(255, 107, 0, 0.15)` avec bordure et lueur néon `box-shadow`).
  * Accessibilité : `role="status"` et `aria-label="Série active : X jours consécutifs"`.

### B. Défi du Jour Dynamique (`#daily-badge`)
* **Génération** : Seed déterministe par date UTC (`dailySeed()`), invariant sur la journée (entre 20 et 60 fa'arapu en 15s).
* **Validation live** : Vérifie l'historique de sessions de la journée (`dayKeyTahiti`). Si au moins une session remplit ou dépasse l'objectif :
  * Le badge passe de `Sprint` à **`✓ Réussi !`** en vert émeraude (`#22C55E`).
  * Le sous-titre félicite l'utilisateur : *"Défi accompli ! Reviens demain pour le prochain 🌺"*.

---

## 4. ⚡ In-Run Game-Feel & Moteur de Combo

Pendant les runs (*Challenge*, *Rythmé*, *Fun*), le joueur reçoit un feedback visuel et tactile continu selon son intensité d'effort :

| Palier | Conditions | Badge / Texte | Effet Visuel Stage | Haptique |
| :--- | :--- | :--- | :--- | :--- |
| **Tier 1** | ≥ 10 tours OU cadence ≥ 2.0/s | `✨ BON TEMPO !` | Cyan néon (`#00F0FF`) | 15 ms |
| **Tier 2** | ≥ 25 tours OU cadence ≥ 2.8/s | `🔥 EN FEU !` | Orange braise + Aura de scène `.stage-on-fire` | 15 ms |
| **Tier 3** | ≥ 50 tours OU cadence ≥ 3.8/s | `⚡ TAMURE LEGEND !` | Rose/Or + Double aura `.stage-legend` | [20, 40, 20] ms |

### Caractéristiques techniques :
* **Déclenchement unique par palier** : Évite le spam visuel et haptique.
* **Animations CSS** : `.combo-pop-anim` avec effet de ressort dynamique (`var(--ease-spring-standard)`).
* **Aura de scène** : `box-shadow` interne subtil qui ne masque pas la caméra.

---

## 5. 🎰 Écran de Résultat Arcade (Effet Wahoo)

À la fin de chaque session, le résultat est délivré de manière dynamique :

### A. Compteur Odomètre Animé (`#result-score`)
* Défilement rapide de `0` jusqu'au score final en 800 ms.
* Équation de transition :
  $$\text{ease} = 1 - (1 - p)^3 \quad (p = \text{progress} \in [0, 1])$$
* Prise en charge des nombres entiers (Challenge sprint, Fun, Rythmé) et décimaux (Challenge cadence peak).

### B. Système de Grades Arcade (`#result-rank-stamp`)
Attribution automatique d'un rang avec titre honorifique polynésien :

* **S+ (Taote Fa'arapu)** : Doré (`#FFD700`) — Record battu OU cadence ≥ 3.6/s OU score ≥ 50.
* **S (Danseur Étoile)** : Rose néon (`#FF2E7E`) — Cadence ≥ 2.8/s OU score ≥ 35.
* **A (Ari'i du Rythme)** : Cyan électrique (`#00F0FF`) — Cadence ≥ 2.0/s OU score ≥ 22.
* **B (Apprenti Danseur)** : Vert émeraude (`#22C55E`) — Cadence ≥ 1.3/s OU score ≥ 12.
* **C (Échauffement)** : Argenté (`#A1A1AA`) — Session de base.

**Animation de Tampon (`stampIn`)** : Le badge grossit à 2.8× avec flou, puis s'écrase sur la carte à échelle 1.0 avec une rotation à -4° et une onde de choc lumineuse.

### C. Bouton Rejouer Héroïque (`#result-retry`)
* Classe `.btn-heroic` avec animation `@keyframes heroBreathing` (cycle de 2.4s).
* Crée une pulsation lumineuse subtile invitant à la revanche immédiate sans être agressive.

---

## 6. 📱 Performance, Haptique & Accessibilité

1. **Haptique** :
   * Implémentée via `navigator.vibrate` sur appareils compatibles (Android Chrome / Safari iOS supporté).
   * Totalement non bloquante et encapsulée dans un `try/catch`.
2. **Accessibilité (a11y & WCAG 2.1)** :
   * Tous les badges et bannières disposent d'attributs `role="status"`, `aria-live="polite"` et `aria-label`.
   * Contraste des couleurs validé sur le thème sombre et clair (≥ 4.5:1).
   * Respect de `prefers-reduced-motion` : les animations complexes se désactivent proprement si l'utilisateur l'a configuré.
3. **Optimisation GPU & Mobile** :
   * Pas de reflow layout pendant les animations (utilisation exclusive de `transform`, `opacity`, `filter`).
   * Zéro fuite de timers `requestAnimationFrame` lors du changement d'écran.

---

## 7. 📸 Story Card 9:16 (Partage Instant Flex)

* **Module** : `modules/share.js` (`generateShareCard`, `shareCard`).
* **Format Haute Définition** : `1080 × 1920 px` (ratio 9:16 standard Stories Instagram, TikTok, Snapchat et WhatsApp).
* **Composition Graphique** :
  * Dégradé luxueux sombre néon avec vagues géométriques polynésiennes (motifs Tiki abstraits).
  * **Grade Arcade géant** estampillé au centre avec couleur thématique et lueur néon.
  * **Score géant + Unité** avec ombre portée lumineuse.
  * **Cartes de statistiques** : Cadence moyenne (`X.X t/s`), Régularité (`XX%`), Temps dansé (`XXs`).
  * **Mention Record Battu** : Badge doré clignotant si nouveau record personnel.
  * **Personnalisation** : Nom du danseur, date locale, hashtag officiel et sticker d'appel à l'action.
* **Partage 1-clic** :
  * `navigator.share({ files: [pngFile] })` ouvrant directement le tiroir natif mobile.
  * Fallback téléchargement direct PNG sur desktop ou navigateurs restreints.

---

## 8. 👻 Mode Ghost / Fantôme de Record (Battez votre double)

* **Module** : `modules/ghost.js` & `modules/video.js` (`drawGhostSkeleton`).
* **Principe** :
  * En mode Challenge et Rythmé, si l'utilisateur possède un record personnel (ou une cadence cible), un **fantôme néon holographique doré** danse en direct sur l'écran.
  * Le fantôme simule un mouvement cinématique parfait de *fa'arapu* orbital calé rigoureusement sur la cadence du record à battre.
* **Rendu Visuel** :
  * Squelette semi-transparent (`globalAlpha: 0.55`) en néon doré avec lignes pointillées holographiques (`setLineDash([4, 4])`) et halo ambré.
  * **Badge Delta en temps réel** : Affiché au-dessus de la tête du fantôme (`👻 +3` en vert émeraude si le joueur a de l'avance, `👻 -2` en rouge s'il a du retard).
* **Contrôle Utilisateur** :
  * Toggle dédié dans l'écran des Réglages : *« Fantôme de record »* (`getSettings().ghostMode`).

---

## 9. 🖐️ Hands-Free Pose Launch & Audio Countdown To'ere

* **Modules** : `modules/challenge.js`, `modules/rythme.js`, `modules/audio.js`, `modules/session-core.js`.
* **Principe** :
  * En phase de calibration, le joueur n'a plus besoin de toucher son écran : lever simplement les 2 mains au-dessus de la tête (`wrists.y < nose.y`) pendant 0.8s déclenche automatiquement le compte à rebours.
  * Décompte sonore polynésien : sons percutants de *To'ere* sur 3, 2, 1 et frappe lourde résonnante de *Pahu* sur GO !

---

## 10. 🎬 Matrix Slow-Motion Replay (0.5x / 0.25x / 1.0x)

* **Modules** : `modules/challenge.js`, `modules/rythme.js`, `index.template.html`.
* **Principe** :
  * Sélecteur de vitesse sous la vidéo de replay (`#replay-video`) : `1.0x`, `0.5x Ralenti 🎬`, `0.25x`.
  * Permet l'analyse technique fine de la rotation du bassin, de l'alignement dorsal et des genoux.

---

## 11. 🌺 Pluie de Fleurs de Tiare (Victoire & Record S+)

* **Module** : `modules/result-effects.js` (`triggerTiareCelebration`).
* **Principe** :
  * Déclenche une pluie spectaculaire de 28 fleurs et pétales de Tiare Tahiti (`🌺`, `🌸`, `🌼`, `✨`, `🌴`) sur l'écran Résultat en cas de Grade S+ ou de Nouveau Record battu.

---

## 12. 🧭 Passeport du Danseur (Couronne & Niveaux XP)

* **Modules** : `modules/stats.js` (`dancerPassport`), `modules/main.js`, `index.template.html`.
* **Progression Dynamique** :
  * 🥉 **Niveau 1 : Tāura (Initié)** — 0 à 250 XP
  * 🥈 **Niveau 2 : Ari'i (Virtuose)** — 250 à 1000 XP
  * 👑 **Niveau 3 : Taote Fa'arapu (Légende)** — > 1000 XP
* Affiché sur la Home avec couronne néon et jauge de progression en temps réel.

---

## 13. ⚔️ Système de Défi Viral VS (Lien de Défi Asynchrone)

* **Modules** : `modules/share.js` (`shareVsChallenge`), `modules/main.js`.
* **Principe** :
  * Bouton `⚔️ Défier un(e) ami(e)` générant un lien URL avec paramètres (`?vs=45&mode=challenge&name=Vaitea&dur=15`).
  * À l'ouverture du lien, bannière d'accueil défi et chargement automatique du score cible dans le **Mode Ghost** !

---

## 14. 🧪 Validation & Tests

* `npm run lint:modules` : 100% validé.
* `python tests/audit-css.py` : 0 classe morte, 0 classe non définie.
* `npm run test:ci` : 100% des suites de tests validées (0 FAIL).
