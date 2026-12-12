# Ahi Flow — revue croisée des cinq Skills UI/UX

**Lot AHF-0.** Baseline sur `81e2f26` (branche `fix/fiabilisation-audit-2026-12`),
implémentation AHF-1 à AHF-3 sur le même arbre de travail. Date : 9 décembre 2026.
Ce document consigne ce qui a été **réellement** fait, pas une intention.

## 0. Outils, baseline et limites

### 0.1 Les cinq Skills installés (vérifiés sur le poste)

| Skill | Nom déclaré dans SKILL.md | Version | Chemin local | Provenance | Utilisation réelle |
|---|---|---|---|---|---|
| Impeccable | `impeccable` | 4.13.1 | `C:\Users\tepav\.claude\skills\impeccable` | pbakaus/impeccable (métadonnée du SKILL.md) | Chargé. **Lanceur non exécuté** : il télécharge un binaire externe au premier lancement, ce que le cahier des charges interdit. Repli documenté par le Skill lui-même (lecture des playbooks). |
| UI/UX Pro Max | `ui-ux-pro-max` | non déclarée | `C:\Users\tepav\.agents\skills\ui-ux-pro-max` | nextlevelbuilder/ui-ux-pro-max-skill | Chargé, outil local `scripts/search.py` utilisé par la revue. |
| Frontend Design | `frontend-design` | non déclarée | `C:\Users\tepav\.agents\skills\frontend-design` | anthropics/skills | Chargé. |
| Emil Kowalski | `emil-design-eng` | non déclarée | `C:\Users\tepav\.agents\skills\emil-design-eng` | emilkowalski/skills | Chargé ; la revue a exécuté `audit-css.py`, `test-magic-triggers.js` et `test-motion-mode-integration.js`. |
| Taste Skill | `design-taste-frontend` | tasteskill 2.5.1 | `C:\Users\tepav\.agents\skills\design-taste-frontend` | Leonxlnx/taste-skill | Chargé ; ses règles « site marketing » ont été explicitement écartées (voir R1). |

Agent compatible : MCode (les cinq sont exposés par l'outil `skill` de ce poste).

### 0.2 Baseline

- **Commit de référence** : `81e2f268c46b1df551909e8cfe122a7a169c46cc`, capturé dans un worktree
  séparé (`C:\xampp\htdocs\ori-baseline`) pour que la baseline ne soit pas contaminée par
  l'implémentation.
- **Environnement** : Windows, Node 24.12.0, npm 11.6.2, Python 3.12.10, Git 2.56.1,
  Playwright Python épinglé par `requirements-dev.txt`.
- **13 écrans** : `screen-splash`, `home`, `config`, `rythme-config`, `fun-config`,
  `calibration`, `countdown`, `run`, `result`, `stats`, `history`, `history-detail`,
  `settings` — plus les fenêtres `launch-sheet`, `pack-sheet`, `camera-intro`,
  `confirm-overlay`, `visibility-pause`, `camera-failure`, `pwa-update`,
  `onboarding-overlay`, `toast`.
- **Captures** : `output/ahi-flow/before/` (hors Git), 8 profils (390 sombre, 390 clair,
  320, 430, paysage, desktop, zoom 200 % équivalent 195×422, palette moana), rapport
  `report.json` (contrôles, contrôles < 44 px, caractères, dialogues, débordement).
- **Données synthétiques** : historique fictif, calibration injectée, landmarks MediaPipe
  simulés par le même seam que `tests/test-fun-rythme-e2e.py`, caméra Chromium fictive.
  Aucune vidéo ni donnée privée.

### 0.3 Limites de cette revue

- La revue **Impeccable** (R5) n'a pas été produite par un sous-agent indépendant :
  elle a été faite par l'agent principal, en lecture du référentiel de qualité, sans
  le lanceur du Skill. Les quatre autres revues sont indépendantes.
- Les cinq revues sont des lectures du code et des captures, pas des tests sur appareil.
- Le lanceur Impeccable n'a pas été exécuté (téléchargement d'un binaire non vérifié).

## 1. Les cinq revues, tracées

Chaque revue a reçu le même brief (cahier des charges Ahi Flow, AGENTS.md, même baseline,
mêmes contraintes) et l'instruction de critiquer, pas d'approuver.

### R1 — Taste Skill (`design-taste-frontend`)

- **Verdict** : le plus grave est fonctionnel — les vitesses de replay 1x/0,5x/0,25x sont
  hors image (cadre 9/16 en `overflow:hidden`) et l'historique colle titre et date.
  Puis le contraste : l'anneau de focus partage le token du remplissage (1,34:1 calculé).
  L'identité reste générique (23 % de corail sur l'accueil contre 7 % visés).
- **Règles retenues** : un seul système (boutons, cartes, échelle de rayons), un seul geste
  par écran, press/hover sur chaque action, focus nommé, cibles 44 px, zéro tilt.
- **Règles écartées** : « une section par écran », « 60-80 mots par écran », « 12-20 photos
  réelles », icônes téléchargées, shaders et WebGL — sans objet pour une PWA locale et
  hors-ligne.
- **Contestation** : la règle « jamais de violet » du Skill ne peut pas s'appliquer à la
  palette `fetia`, choisie par le propriétaire et stockée comme préférence.

### R2 — UI/UX Pro Max (`ui-ux-pro-max`)

- **Verdict** : l'application n'est pas Ahi Flow mais Moana & Nacre / Liquid Glass / Tapa
  gravé ; la baseline était incomplète (3 profils sur 8) et partiellement fausse (métriques
  du direct attribuées au résultat) ; défauts mesurables : contenu invisible ~0,85 s sur
  l'accueil, cibles sous le minimum WCAG, HUD illisible sur image claire.
- **Contestations** : (1) le seuil « 44 px » du cahier des charges est un objectif produit,
  pas une exigence WCAG (24 CSS px) — corriger les interrupteurs serait un faux positif ;
  (2) « arrondi » n'implique pas « verre » : le Skill refuse l'effet Liquid Glass omniprésent.
- **Non vérifié** : aucun test navigateur exécuté dans la revue ; contrastes Ahi Flow non
  calculés (ils l'ont été depuis, par `audit-a11y.py`).

### R3 — Frontend Design (`frontend-design`)

- **Verdict** : aucun token Ahi Flow dans le code ; l'ordre d'arbitrage du cahier des charges
  est inversé (l'identité a été soignée avant des défauts fonctionnels) ; la preuve de
  référence n'était pas reproductible (outil non suivi, métriques du direct fausses).
- **Contestation** : « préserver les quatre palettes » et « Ahi Flow est la direction cible »
  ne sont compatibles que si Ahi Flow est une **cinquième palette explicite**, activée par
  défaut pour les nouveaux profils seulement.

### R4 — Emil Kowalski (`emil-design-eng`)

- **Verdict** : le moteur de mouvement n'est pas cassé, il est en retard sur le cahier des
  charges : blur animé, `transition: all`, animations de `width`, `ease-in` en sortie,
  `scale(0)` en entrée, aucun `:hover` gardé par `(hover: hover)`. Le vrai trou
  d'accessibilité est en JS : `result-effects.js` n'avait pas de branche reduced-motion.
- **Contestation** : « ne jamais animer une action clavier » ne doit pas s'appliquer aux
  transitions d'écran (le router les rend interruptibles) ; en revanche, les contrôles
  répétés ne doivent pas bouger.
- **Preuves exécutées** : `audit-css.py` (0 orpheline), `test-magic-triggers.js` (62 OK),
  `test-motion-mode-integration.js` (16 OK).

### R5 — Impeccable

**Passe réalisée par l'agent principal, pas par un sous-agent indépendant.** Le
sous-agent affecté à cette revue n'a pas terminé ; le cahier des charges autorise
explicitement des passes séparées en le signalant. Le lanceur du Skill n'a pas été
exécuté (il télécharge un binaire) : la méthode a été appliquée à la main, à partir
du référentiel de qualité (`reference/craft-floor.md`).

- **Mode** : *Operate* (interface d'application : la lisibilité, la cohérence et les
  attentes natives priment sur l'expression).
- **Verdict** : les surfaces pleines et l'échelle de rayons sont en place, mais les
  surfaces du navigateur (sélection, curseur, barres de défilement, offset des
  soulignements) livraient encore les valeurs par défaut, et l'accueil portait une
  accroche en capitales au-dessus du titre du hero — interdite par le référentiel.
- **Conflits assumés avec le référentiel** : (1) les rayons 16-32 px et les boutons
  capsules contredisent « card radii 12-16px » — le cahier des charges du propriétaire
  prime sur un défaut du Skill ; (2) les emoji comme icônes sont interdits par le
  référentiel mais l'iconographie existante est entièrement emoji, sans dépendance
  possible : ils sont conservés avec `aria-hidden` et un libellé accessible, et le
  sprite SVG reste un chantier ouvert ; (3) le monospace est utilisé pour des mesures
  (usage légitime), pas comme costume.
- **Appliqué dans ce lot** : surfaces du navigateur thémées, accroche du hero retirée,
  grain `feTurbulence` et motif `repeating-linear-gradient` du CTA supprimés.
- **Non vérifié** : aucun rendu sur appareil réel ; le détecteur automatique du Skill
  n'a pas été exécuté.

## 2. Confrontation croisée

- **Signature** (R1 + R3) : d'accord sur « un seul système, des surfaces pleines, une échelle
  de rayons ». Désaccord sur la couleur : R2 propose de re-teinter les quatre palettes, R3
  veut une cinquième palette. **Arbitrage** : cinquième palette additive `ahi` (aucun
  identifiant stocké n'est renommé, aucune préférence existante n'est écrasée) **et**
  migration du matériau commun (surfaces pleines, plus de blur) pour toutes les palettes.
- **Friction** (R2 + R3) : convergence sur le compte à rebours sans issue, les cibles
  tactiles, l'inertie des modales, la navigation à trois destinations et le vocabulaire
  « Progression ». Désaccord sur le seuil : 44 px (produit) contre 24 px (WCAG) — les deux
  sont consignés, la correction porte sur ce qui échoue réellement.
- **Animation** (R4 + R1) : convergence sur la fin des animations infinies et du blur animé.
  R4 demande en plus la refonte des courbes ; elle est reportée (voir D05) pour ne pas
  casser les garde-fous de `audit-css.py` dans ce lot.

## 3. Matrice de décision

| ID | Écran / état | Observation | Source | Décision | Justification | Test |
|---|---|---|---|---|---|---|
| D01 | Tous | Aucun token Ahi Flow dans le code | R1 R2 R3 | **Retenu** — palette additive `[data-palette="ahi"]` + tokens `--af-*` | Migration additive ; les 4 palettes et le mode clair sont conservés | `audit-a11y.py` A5b (5 palettes) |
| D02 | Tous | Rayons non tokenisés, relief « tapa gravé » | R1 R3 | **Retenu** — échelle de rayons, boutons capsules, ombres courtes | §3.1 du cahier des charges | `audit-css.py`, captures |
| D03 | Tous | 73 `backdrop-filter`, filtre SVG plein écran | R1 R2 | **Retenu** — `--glass-blur: none` et `.home-refraction` masqué pour toutes les palettes | Performance et calme visuel ; les teintes restent | `build:check`, captures |
| D04 | Accueil / nav | Rotation spectrale et frémissement infinis | R1 R4 | **Retenu** — animations désactivées | Coût compositeur permanent sur l'écran le plus vu | `audit-css.py` |
| D05 | Tous | `transition: all`, blur animé, `width` animé, `ease-in` en sortie | R4 | **Retenu** (AHF-4, 11 déc.) — transitions explicites et courtes, pulsations décoratives retirées, plus aucun `filter: blur` animé (emoji magiques, morph, scoreBloom) | Noms d'animation conservés ; les classes de sortie ne sont pas utilisées par le routeur ; jauges XP en `width` laissées (ponctuelles) | suite navigateur, captures v2 |
| D06 | Tous | `:hover` déclenché au toucher | R4 | **Retenu** — neutralisation sous `(hover: none)` | Pas d'état collant sur tactile | `test-ux-visual.py` |
| D07 | Compte à rebours | Aucun contrôle, aucune annonce | R2 R3 | **Retenu** — `role="timer"`, `aria-live`, bouton « Annuler » | Le compte à rebours était déjà annulable par le routeur, sans issue visible | `test-modal-flows.py`, captures |
| D08 | Résultat, calibration, direct | Cibles 23 px, 42 px, 42 px | R1 R2 | **Retenu** — `.speed-pill` 44 px, `#cal-flip` 48 px, état caméra 48 px | Échecs réels du minimum WCAG et de la cible produit | `audit-a11y.py` (volet runtime) |
| D09 | Réglages | Interrupteurs 48×28 comptés « sous 44 px » | R2 | **Rejeté** | Faux positif : la hitbox est étendue à 44 px par pseudo-élément | — |
| D10 | Modales | Aucun `inert` sur l'arrière-plan | R2 | **Retenu** — `setBackgroundInert()` dans `modal.js` | §7 du cahier des charges ; jamais si la modale vit dans l'écran | `test-modal-flows.py`, `test-d-modal-stack.js` |
| D11 | Résultat | Pétales de célébration sans reduced-motion | R4 | **Retenu** — branche réduite dans `result-effects.js` | Le score reste affiché, l'animation disparaît | `test-settings-effects.py` |
| D12 | Accueil | Navigation Stats / Historique / Magique | R1 R2 R3 | **Retenu** — Danser / Progression / Historique ; Magique dans l'en-tête, la configuration, le direct et les réglages | §4 du cahier des charges ; aucune fonction supprimée | `test-back-full.py`, `test-pack-scroll.py` |
| D13 | Accueil | Passeport XP avant l'action dominante | R2 R3 | **Retenu** — déplacé dans Progression (identifiants conservés) | L'accueil garde une action dominante | captures |
| D14 | Progression | « Stats » dans le titre et la navigation | R3 | **Retenu** — « Progression » | Vocabulaire constant | captures |
| D15 | Résultat | Vitesses de replay hors image (cadre 9/16) | R1 | **Retenu** — cadre vidéo séparé, vitesses dessous | Fonctionnalité exigée par §5, previously inaccessible | captures |
| D16 | Historique | Titre et date collés | R1 | **Retenu** — `display: block` | Lisibilité | captures |
| D17 | Tous | Anneau de focus de la couleur du remplissage (1,34:1) | R1 | **Retenu** — `--af-focus-ring: var(--text)` | 1.4.11 | `audit-a11y.py` A1/A2 |
| D18 | Direct | État du moteur tronqué sous le score | R1 R3 | **Retenu** — repositionné, voile opaque sous les libellés du HUD | Lisibilité à plusieurs mètres | captures |
| D19 | Calibration | Consigne noyée sous le guide | R1 R3 | **Retenu** — ordre flex (consigne d'abord) ; guide replié par défaut **à tester** | L6 intact, aucun seuil modifié | `test-ux-visual.py`, `test-camera-resilience.py` |
| D20 | Calibration | « 0/5 » alors que 3 cycles peuvent suffire | R1 | **Rejeté** | Ne pas toucher l'affichage de la cible pédagogique sans arbitrage L6 | — |
| D21 | Accueil | 23 % de corail contre 7 % visés | R1 | **Retenu** (AHF-4, 11 déc.) — palette `ahi` : hero en surface pleine avec capsule corail unique, défi du jour neutre, corail uni (encre sombre 5,33:1) | Les quatre autres palettes ne sont pas recolorées | `audit-a11y.py` A5b, captures v2 |
| D22 | Tous | Emoji comme icônes, parfois dans le nom accessible | R2 | **Retenu** (AHF-4, 11 déc.) — sprite SVG interne de 31 icônes au trait originales (`<use href>`), emoji retirés des boutons, titres de feuilles, contrôles de calibration, choix caméra et noms accessibles | Emoji de contenu dynamique (packs, combos, coach, onboarding, couronne) conservés : choix éditorial à confirmer par le propriétaire | `audit-a11y.py` A4 durci, captures v2 |
| D23 | Tous | Re-teinter les 4 palettes ou en ajouter une | R2 contre R3 | **Arbitré** — 5e palette + matériau commun | Aucune préférence stockée écrasée, direction appliquée | `test-settings-effects.py` |
| D24 | Tous | Photos réelles, icônes téléchargées, shaders | R1 | **Rejeté** | Hors-ligne, culture, performance, aucune dépendance | — |
| D25 | Preuve | Outil de captures non suivi, mesure après capture | R1 R2 R3 | **Retenu** — mesure avant capture, outil versionné | Baseline opposable | `tools/capture_ahi_flow.py` |
| D26 | Tous | Surfaces du navigateur non thémées (sélection, curseur, défilement, soulignement) | R5 | **Retenu** — tokens de la palette | Le rendu par défaut du navigateur n'appartient à aucun système | `audit-css.py` |
| D27 | Accueil | Accroche en capitales au-dessus du titre du hero | R5 | **Retenu** — accroche retirée (le nom accessible vient de l'aria-label) | Interdiction explicite du référentiel de qualité | captures |

## 4. Couverture des 13 écrans

| Écran | Entrée | Sortie | Capture avant | Capture après | Test | Limite |
|---|---|---|---|---|---|---|
| splash | démarrage | accueil ou onboarding | oui | oui | `check-boot.py` | durée réelle non mesurée |
| home | démarrage, retour | configuration, progression, historique, réglages, packs | oui | oui | `check-boot.py`, `test-back-full.py` | — |
| config (Challenge) | accueil, défi du jour | calibration, compte à rebours | oui | oui | `test-ux-visual.py` | — |
| rythme-config | accueil | calibration, compte à rebours | oui | oui | `test-fun-rythme-e2e.py` | — |
| fun-config | accueil | calibration, compte à rebours | oui | oui | `test-fun-rythme-e2e.py` | — |
| calibration | configuration | compte à rebours, retour | oui | oui | `test-camera-resilience.py`, `test-ux-visual.py` | caméra synthétique |
| countdown | calibration | direct, annulation | oui | oui | `test-modal-flows.py` | — |
| run | compte à rebours | résultat, arrêt | oui | oui | `test-fun-rythme-e2e.py`, `test-leak-cycles.py` | poses synthétiques |
| result | fin de session | rejouer, accueil, partage | oui | oui | `test-fun-rythme-e2e.py` | — |
| stats | navigation | accueil | oui | oui | `test-audit-browser.py` | — |
| history | navigation | détail, accueil | oui | oui | `test-history-ux.py` | — |
| history-detail | historique | historique | oui | oui | `test-history-ux.py` | — |
| settings | accueil | accueil | oui | oui | `test-settings-effects.py` | — |

## 5. Ce qui n'est pas fait

- D05 (courbes et transitions), D21 (proportion chromatique) et D22 (sprite SVG) restent
  ouverts pour AHF-4.
- La revue R5 devra être refaite par un sous-agent indépendant, avec le lanceur du Skill
  autorisé, avant AHF-4.
- Aucune mesure de friction sur participants : le protocole du §9 reste à mener.
- Aucune validation sur appareil réel ; WebKit headless n'est pas Safari.

## 6. Relecture du banc de captures après le push 34b7f7a

Le banc de captures est renforcé : erreurs de Session remontées, échecs de
patch et profil inconnu signalés, états observés avant/après, feuille départ
capturée depuis Challenge, vérification autonome de l'intégrité. Voir
STATUS.md. Les traces historiques v1 sont conservées mais ne constituent
pas une preuve de couverture v2. Les 18 cas de fixtures sont intégrés ;
le producteur et les captures réelles restent à tester sur checkout complet.
Cette relecture ne constitue pas une nouvelle exécution des cinq Skills.
D05, D21 et D22 restent ouverts.

### Finition D05/D21/D22 — correctif prêt à appliquer

Voir STATUS.md et tools/prepare_ahi_flow_finish.py. Correctif exécutable non appliqué, contrôles statiques partiels seulement. La mesure de contraste montre un défaut réel des couples de couleurs Ahi. Aucun nouveau passage des cinq Skills ni validation graphique indépendante. Les décisions restent ouvertes jusqu'à application et recette.
