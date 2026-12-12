# Ahi Flow — direction artistique et cahier des charges UI/UX

**Décision du propriétaire, 9 décembre 2026 (Tahiti).** Mission de refonte à
transmettre à l'agent local. Direction choisie : Ahi Performance évolué en
Ahi Flow, avec des formes plus arrondies inspirées d'iOS. Le propriétaire
confirme avoir installé localement Impeccable, UI/UX Pro Max, Taste Skill,
Frontend Design et Emil Kowalski Skills ; leur présence et leurs versions
doivent être vérifiées sur le poste. Les cinq doivent participer à la
confrontation des propositions avant l'implémentation. Ce document ne
certifie ni leur utilisation effective ni une refonte déjà réalisée.

## 0. Contexte et autorité de la décision

- Dépôt : https://github.com/VaiariiTepa/ori-challenge
- Branche de travail : `fix/fiabilisation-audit-2026-12`, PR #1.
- Base observée avant cette note : `9ba19f7cef37873a5186eac9c9bc2db8eade624c`.
  Elle est en avance de 5 commits sur master (`eaa37e7`), sans divergence
  constatée. Le code de L6/L7 et les preuves locales sont déjà présents.
- Lire [AGENTS.md](../AGENTS.md), [PROJECT-MEMORY.md](PROJECT-MEMORY.md),
  [ROADMAP.md](ROADMAP.md), [STATUS.md](STATUS.md),
  [LOCAL-AGENT-HANDOFF.md](LOCAL-AGENT-HANDOFF.md),
  [CALIBRATION-PEDAGOGY.md](CALIBRATION-PEDAGOGY.md),
  [DESIGN-SYSTEM.md](DESIGN-SYSTEM.md) et [TEST-PLAN.md](TEST-PLAN.md).
- Cette note est la nouvelle référence **cible** pour les choix artistiques,
  ergonomiques et navigationnels. Le DESIGN-SYSTEM existant décrit notamment
  Moana & Nacre, Liquid Glass et Tapa gravé : conserver ses contrats utiles
  et preuves de contraste, mais ne pas traiter ses anciens choix esthétiques
  comme prioritaires sur Ahi Flow. Mettre à jour le design system au moment
  de la réalisation en distinguant cible, implémentation et preuves.
- L6 (pédagogie), L7 (paquet et matrice) ont été exécutés localement selon
  STATUS. L8 diagnostic, L9 concurrence et L10 profilage restent à traiter ;
  coordonner la refonte avec eux. Ne pas annuler les corrections déjà livrées.
  Le run distant 48428918868 est signalé sans runner ni étapes ; ne pas
  présenter cette situation comme un PASS ou intervenir sur la facturation.
- Le présent relais est documentaire, pas un changement de produit ni un
  accord de publication. Ne pas fusionner, déployer ou modifier master.
  Préserver les préférences des utilisateurs existants et les données.

## 1. Vision : une identité forte, une interaction douce

Ori-Challenge est d'abord un espace de pratique ludique du 'ori Tahiti,
mobile, local et sans compte. L'utilisateur vient danser, pas apprendre un
logiciel. Le résultat recherché est une application reconnaissable,
polynésienne contemporaine, sportive, premium, épurée, chaleureuse, rapide,
complète et rassurante. Ahi Flow conserve l'énergie volcanique d'Ahi
Performance sans transformer tous les écrans en compétition permanente.

Intensité volontairement modulée :
- Accueil : inviter, donner envie, une action dominante.
- Préparation : calme, décisions peu nombreuses, aucun jargon obligatoire.
- Calibration : calme, guidage concret et état réel, une consigne prioritaire.
- Direct : immersion, lisibilité à distance, sécurité, très peu de chrome.
- Résultat : célébration courte et proportionnée, puis retour au calme.
- Progression/historique/réglages : clarté, densité maîtrisée et contrôle.

Ne jamais confondre score, XP, niveau, régularité ou cadence estimée avec
un jugement de technique, de valeur artistique ou de maîtrise culturelle.
Ne pas inventer de motifs sacrés, symboles ou traductions tahitiennes. La
signature circulaire peut évoquer le mouvement du fa'arapu et l'énergie,
sans prétention ethnographique. Faire valider les formulations et
illustrations pédagogiques par une personne enseignante du 'ori.

## 2. Protocole obligatoire : faire travailler les cinq Skills

### 2.1 Vérifier les outils sans les réinstaller aveuglément

Relever pour chaque Skill son nom exact déclaré dans SKILL.md, provenance
(dépôt, version/commit ou empreinte si disponible), chemin local et agent
compatible. Par exemple lister les installations globales et celles du
projet avec le gestionnaire effectivement installé, puis lire les fichiers
SKILL.md et références nécessaires. Les noms de dossiers varient ; ne pas
supposer que les commandes précédentes ont tout installé. Ne pas télécharger
ou exécuter de scripts non vérifiés, téléverser du code ou des données
privées vers des services tiers, ni activer de télémétrie. Aucun contournement
des protections. Ne pas ajouter de dépendance runtime juste parce qu'un
Skill propose React, Tailwind, Framer Motion ou un kit externe. Conserver
HTML/CSS/JS natif, PWA et ressources locales. Si un Skill manque ou est
incompatible, indiquer le blocage, demander la résolution appropriée et
poursuivre le travail sûr ; ne pas prétendre l'avoir utilisé.

| Skill | Rôle dominant, non exclusif | Source |
|---|---|---|
| Taste Skill | Direction artistique, composition, personnalité, critique du caractère générique | https://github.com/Leonxlnx/taste-skill |
| UI/UX Pro Max | Parcours, architecture d'information, design system, accessibilité, responsive | https://github.com/nextlevelbuilder/ui-ux-pro-max-skill |
| Frontend Design (Anthropic) | Composants, cohérence typographique et traduction du concept en interface réaliste | https://github.com/anthropics/skills/tree/main/skills/frontend-design |
| Emil Kowalski Skills | Micro-interactions, mouvement intentionnel, tactilité, animation performante | https://github.com/emilkowalski/skills |
| Impeccable | Audit transversal, simplification, contraste, finition et vérification du résultat | https://github.com/pbakaus/impeccable |

### 2.2 Confronter les cinq, pas seulement les mentionner

1. Faire une baseline du vrai dépôt : captures des 13 écrans, fenêtres,
   erreurs et états pertinents, inventaire des actions et règles actuelles,
   parcours débutant/régulier, mesure de la friction et des performances.
   Utiliser des données synthétiques et des poses simulées, jamais de
   vidéo privée committée. Noter le SHA et environnement.
2. Soumettre **le même brief Ahi Flow, la même baseline et les mêmes
   contraintes** séparément à chacun des cinq Skills. Si des sous-agents
   indépendants sont disponibles, les affecter à des revues en lecture
   seule ; sinon faire cinq passes séparées et le signaler. Demander à
   chacun de critiquer les propositions existantes, pas de les approuver
   par complaisance. Chaque revue doit proposer des améliorations de
   direction, une justification, une alternative si utile, des risques et
   une preuve attendue. Relever ce qu'il faut préserver.
3. Faire relire les recommandations croisées : Taste et Frontend Design
   examinent la signature, UI/UX Pro Max et Impeccable examinent la friction,
   Emil et Impeccable examinent chaque animation. Chaque Skill a le droit
   de contester un autre ; ne pas masquer les désaccords. Rejeter une
   proposition séduisante si elle gêne la caméra, l'accessibilité ou la
   compréhension. Ne pas produire cinq refontes incompatibles.
4. Établir une matrice de décision dans `docs/AHI-FLOW-SKILLS-REVIEW.md` :
   ID, écran/état, observation, Skill(s) source et version, suggestion,
   preuve/référence, bénéfice utilisateur, risques, coût, compatibilité,
   accord/désaccord, décision (retenu/adapté/rejeté/à tester), justification,
   test et responsable. Inclure cinq revues traçables, synthèse, arbitrages,
   et limites. Un résultat non observé n'est pas une preuve.
5. Produire un seul design system et une seule architecture, puis une
   maquette fidèle de tous les parcours. Comparer avant/après sur les
   captures et tâches réelles. Affiner selon les preuves, pas selon un vote.
   Présenter les divergences structurantes au propriétaire (changement
   d'identité, suppression de fonction, politique de confidentialité,
   changement de mesure) avant de les imposer. Les corrections ordinaires
   de présentation dans ce cadre sont à réaliser.
6. Après réalisation, repasser les cinq Skills, chacun sur son domaine ET
   sur l'expérience globale, et enregistrer les points résolus/restants.
   Impeccable ne remplace pas les tests navigateur. Emil ne remplace pas
   la mesure de performance. Ne jamais inventer un score de qualité.

Ordre d'arbitrage : confidentialité, sécurité et intégrité des données >
fonctionnalités et mesure correcte > accessibilité > compréhension et
fluidité > performance mesurée > identité et finition décorative.
Les limites culturelles et le choix du propriétaire priment sur les
tendances graphiques. Si deux solutions satisfont les contraintes, privilégier
la plus simple à comprendre et maintenir, vérifiée par observation.

## 3. Système visuel cible : Ahi Flow arrondi

Valeurs initiales à tester, non des contrastes certifiés :

| Rôle | Sombre | Intention |
|---|---|---|
| Fond volcan | #171717 | Repos visuel, pas noir pur partout |
| Surface basalte | #272727 | Cartes et zones groupées |
| Surface élevée | #343434 | Feuilles, sélection, séparation |
| Corail Ahi | #EA603D | Action dominante, accent énergétique |
| Or | #F5BE4B | Sélection, accomplissement, repères |
| Nacre | #F2EEE5 | Texte principal |
| Secondaire | #B9B2A6 | Texte auxiliaire lisible |

Proportion artistique indicative : 65 % fond, 25 % surfaces, 7 % accent
corail, 3 % or. Ne pas la transformer en règle métrique rigide. Corail
avec texte sombre si le contraste le permet ; contrôler chaque couple,
état et thème avec outils et rendu réel. Les alertes et succès ont des
tokens sémantiques distincts, texte explicite et icône ; jamais la couleur
seule. Prévoir fond opaque sous les HUD caméra et contre-jours. Préserver
les quatre palettes actuelles et le mode clair ; utiliser une migration
additive et ne pas renommer silencieusement les IDs stockés ('afi'/'hibiscus'
etc. vérifier dans le code). Pour les nouveaux profils, Ahi Flow est la
direction cible ; préciser et vérifier le choix d'activation par défaut et
la migration avant d'écraser une préférence existante. Le mode clair doit
être conçu au même niveau (nacre chaude, texte basalte, accents adaptés).
Toutes les combinaisons doivent rester lisibles ; aucune préférence ne doit
réinitialiser la calibration sauf celles qui le nécessitent déjà.

### 3.1 Formes douces façon iOS, sans copie ni Liquid Glass excessif

- Boutons principaux : capsule ou rayon 20–28 px selon hauteur, 48–56 px
  de haut au minimum visé, texte lisible, une action principale claire.
  Boutons secondaires : rayon 14–18 px, même hauteur utile.
- Petites cartes : rayon 16–20 px ; cartes principales et hero : 24–32 px ;
  feuilles basses : 28–32 px en haut, dialog centré : 24–28 px.
- Segments et sélections : capsule ou rayon 14–20 px avec indicateur
  sélectionné très distinct. Ne pas donner l'aspect d'un bouton aux textes
  non cliquables. Icônes seules uniquement si convention familière et
  libellé accessible ; libellés visibles pour actions vitales.
- Groupes de réglages façon listes groupées : surface arrondie, séparateurs
  internes discrets, zones de clic généreuses. Ne pas empiler des cartes
  arrondies dans des cartes arrondies sans nécessité ; rayon interne
  cohérent avec le padding et le rayon externe. Les cibles tactiles
  comptent, pas seulement l'apparence du bouton.
- Navigation basse : barre stable, fond opaque ou légèrement translucide
  hors caméra, safe areas, sélection par symbole + texte + forme.
  Pas de gestes cachés obligatoires. Feuilles basses accessibles via
  bouton fermer ; glissement facultatif, alternative clavier.
- Signature : cercles ouverts, arcs et répétitions rythmiques sobres,
  notamment sur hero, compte à rebours et célébrations. Éviter décor
  pseudo-tapa systématique, dégradés IA génériques, surabondance de badges,
  néons, texte en capitales partout, ombres lourdes. L'esthétique arrondie
  ne signifie pas effet de verre omniprésent ; surfaces solides privilégiées.
- Deux familles déjà embarquées : Archivo pour les titres/texte,
  JetBrains Mono ou chiffres tabulaires pour mesures. Texte courant visé
  16 px, interligne 1.45–1.6, libellés brefs. Titres expressifs mais
  majuscules limitées. Échelle espacements 4/8/12/16/24/32, marge mobile
  cohérente ; agrandissement 200 % et reflow 320 CSS px sans perte.
- Composants avec états : normal, actif, pressé, focus visible, désactivé
  expliqué, chargement, succès, avertissement, erreur, vide, indisponible.
  Définir tokens CSS centralisés pour couleurs, rayons, espacements,
  typographie, élévation et durée. Pas de répétition de valeurs arbitraires.

### 3.2 Mouvement et tactilité

Le mouvement explique (origine/destination, confirmation, changement de
contexte), il ne distrait pas. Micro-interactions courtes, par exemple
120–220 ms pour retour tactile et 200–320 ms pour transition de feuille,
à valider. Favoriser transform/opacity, sans layout thrash, sans blur
animé, pas de particules infinies sur écran de préparation. Pas de flash
rapide. Réserver célébrations aux moments utiles, toujours escamotables.
Préférences son, vibrations et réduction d'animations respectées, y
compris Fun. En Fun, distinguer les effets visuels du calcul des points ;
ne jamais changer la mécanique, les bonus ou les unités par un changement
cosmétique. Si les effets restent obligatoires selon le contrat de mode,
les rendre discrets ou statiques en réduction de mouvement. Aucun son
surprise avant consentement/interaction compatible navigateur.

## 4. Architecture et réduction de la friction cognitive

La divulgation progressive ne doit pas devenir dissimulation. Montrer
l'action principale, un résumé modifiable des paramètres et les fonctions
secondaires au bon moment. Chaque écran répond : où suis-je, que faire,
que se passe-t-il, comment revenir ? Navigation et vocabulaire constants,
reconnaissance plutôt que mémorisation, pas de jargon de moteur de pose
dans le parcours normal. Aucun écran redondant ni tutoriel imposé à chaque
session. Une action simple ne requiert pas de confirmation inutile.

Trois destinations principales proposées : **Danser, Progression,
Historique**, avec icône + libellé, sélection évidente. Réglages accessibles
depuis un emplacement stable hors run ; retour clair sur les sous-écrans.
Mode Magique accessible depuis configuration, direct et réglages, sans
quatrième destination indispensable. Vérifier la découvrabilité du défi
quotidien, des packs et des autres modes après déplacement. Conserver le
défi reçu via URL, les recommandations et le passeport, sans pression
artificielle. Respecter retour navigateur, focus, positions de défilement
et réglages brouillons ; pas de perte silencieuse si retour/fermeture.

Première séance : Danser -> préparation recommandée (Sprint 15 s,
Standard comme point de départ, choix replay explicite) -> explication
caméra au moment utile -> permission navigateur -> cadrage/repère ->
compte à rebours -> direct -> résultat. Ne pas promettre un démarrage
instantané si modèle/permission/calibration manquent. Parcours régulier :
reprendre les derniers réglages valides avec résumé visible et accès
immédiat à modifier ; départ rapide en 1–2 interactions lorsque toutes
les conditions réelles sont satisfaites. Ne jamais contourner une
permission, une calibration invalide ou un besoin de préparation.

Rassurer : analyse sur l'appareil ; distinguer analyse du flux et création
d'un replay. Proposition à valider : replay OFF par défaut pour les
nouveaux profils avec choix explicite, conserver les préférences déjà
enregistrées. Ne pas affirmer qu'un replay n'existe pas quand il existe,
ni confondre arrêt d'analyse et arrêt de caméra. Ne pas forcer le partage
ni l'installation PWA. Si refus caméra, revenir aux autres fonctions
accessibles avec aide contextuelle et possibilité de réessai, pas de boucle
de demandes. Les délais d'initialisation, modèle précis, cache hors ligne,
permission, manque d'espace et interruptions ont un état réel, une
explication courte et une issue.

## 5. Couverture fonctionnelle : les 13 écrans réels

Vérifier l'inventaire contre le HEAD réel et les modules au début du lot.
Ne pas prendre une maquette conceptuelle pour un état du code. Ne supprimer
aucune fonction à l'insu du propriétaire. Un écran peut être restructuré
ou regroupé si la tâche reste accessible et testée.

| Écran / identifiant historique | Intention Ahi Flow et éléments à préserver |
|---|---|
| Démarrage / screen-splash | Identité courte, état de chargement réel, aucun délai décoratif imposé ; erreurs récupérables. |
| Accueil / screen-home | Hero arrondi « Danser maintenant », résumé Sprint 15 s ou dernière configuration valide ; choix explicite des trois modes ; défi du jour facultatif, VS reçu visible si présent ; recommandation secondaire ; passeport, XP, streak surtout dans Progression. |
| Challenge / screen-config | Durée 15/30/60 s ; Sprint, Endurance, Cadence max et profils Standard/Rapide/Très rapide ; résumé unités et record comparable ; paramètres secondaires dépliables ; Magique, cible VS si reçue, replay et départ. Garder les durées/profils réels. |
| Rythmé / screen-rythme-config | Trois pistes Pahu/Ukulélé/Ambiance, import local, BPM estimé ajustable pour piste importée, boucle/passage quand compatible, durée, Magique, record et cible VS ; pas de jargon audio. |
| Fun / screen-fun-config | Danse libre, durée, points Fun, défis surprises, effets Magiques selon contrat ; pas de confusion avec compteur fa'arapu. |
| Calibration / screen-calibration | Caméra large, tête/pieds visibles, contrôle frontale/arrière, 4 repères et progression utile ; consigne dominante, détails à la demande ; contrôles pose/angle/cadre/lumière/taille/stabilité continuent ; calibration existante uniquement si valide, retry et retour. |
| Compte à rebours / screen-countdown | Gros chiffres, signal sonore/haptique facultatif, aucun démarrage si conditions invalides ; retour/annulation selon contrat et interruption propre. |
| Direct / screen-run | Score avec unité correcte (tours, cadence, pts), temps restant, état suivi et commandes essentielles ; Magique, packs, flip, arrêt ; BPM/onde en Rythmé, défi/boost en Fun, combos et ghost existants si pertinents ; ne pas superposer les effets sur le corps. |
| Résultat / screen-result | Score principal, unité, durée réelle, record si comparable, coach bienveillant, onde indicative, replay audio et vitesses 1x/0,5x/0,25x, cadence/régularité/session, rejouer/accueil, story 9:16, défi ami, partage vidéo selon disponibilité ; détails dépliables, pas de record/VS pour session partielle. |
| Progression / screen-stats | Série, pratique/XP/niveau, temps cumulé, records et moyenne, conditions comparables par version et réglages, graphique 7/30/90 j, données textuelles, succès et conditions, export CSV, état vide engageant. |
| Historique / screen-history | Filtres Tous/Challenge/Fun/Rythmé, date/durée/unité visibles, distinction partielle, détails et replay indisponible correctement signalés ; pagination/scroll selon limite réelle. |
| Détail / screen-history-detail | Mesures, vrai replay/absence, plein écran si disponible, retour, suppression confirmée d'une session et de son replay sans effacer cumuls/XP/records. |
| Réglages / screen-settings | Groupes arrondis : calibration, packs, son/guidage/vibrations/volumes, replay/boucle, Équilibré/Précis, palettes et thème, Ghost, réduction du mouvement, nom, HTTPS, tutoriel, installation/hors ligne, stockage, export/import JSON, suppressions, confidentialité, glossaire. Avancés repliables mais trouvables. |

### 5.1 Calibration : conserver L6 et améliorer l'affichage

Le guide pédagogique L6 a été intégré par l'agent local. Ne pas revenir
aux anciens textes ou anciennes règles. Séquence : installation stable,
cadrage et lumière, immobilité avant signal, cycles naturels. La cible
est cinq cycles ; trois peuvent suffire selon les conditions prévues
par le moteur. Ne pas faire croire qu'il faut systématiquement cinq
cycles ou imposer une vitesse maximale. Fun a son propre parcours de
repère/détection : respecter le code et ne pas exiger un fa'arapu si
ce mode ne le nécessite pas. Ne modifier aucun seuil, métrique, ordre
des contrôles moteur ou durée de validation simplement pour obtenir
une belle barre de progression.

Une consigne dominante priorisée par l'état réel, texte bref et pictogramme
si utile ; éviter les changements de texte à chaque frame, annonces
vocales répétitives, progression fictive. Stabiliser la présentation,
pas les données de mesure. En erreur : quoi faire, comment, prochain
état. Les aides détaillées restent accessibles. Tester six vérifications,
changement caméra, pause, sortie du cadre, luminosité, modèle en
chargement, réutilisation et retry. Le guidage sonore est un complément,
pas un prérequis pour comprendre.

### 5.2 Direct et mesures

Score et timer grands, chiffres tabulaires, unités visibles, état
« suivi actif / repositionne-toi / analyse interrompue ». Le téléphone
peut être posé à plusieurs mètres : tester réellement la lisibilité.
Sur petit écran, ne pas réduire le cadre au profit de badges. Les actions
Arrêter et retour après interruption sont facilement reconnaissables.
Éviter une confirmation automatique sur arrêt si elle prolonge l'activité ;
conserver le comportement de session écourtée et le signaler au résultat.
Ne pas rendre les contrôles vitaux accessibles uniquement via gestes.
Respecter les métriques v2 et comparer des unités et conditions identiques.
Aucune note de technique, diagnostic médical, classement culturel ou
conseil de forcer le corps. Un score faible ou une détection insuffisante
ne doit pas devenir un jugement.

### 5.3 Toutes les fenêtres, sorties et états à traiter

- Onboarding 3 étapes et possibilité de passer/revoir, contenu L6 intact ;
  introduction caméra avec choix Auto/Frontale/Arrière, confidentialité,
  préparation et annulation. Permission native = système, pas une fausse
  boîte de dialogue.
- Feuille départ direct / recalibrer, seulement quand repère valide ;
  feuille neuf packs (Étoiles, Feu, Océan, Fleur, Arc-en-ciel, Fun,
  Halloween, Noël, Premium), aperçu et sélection persistée, pas d'explosion
  obligatoire ; distinction pack actif et sélection.
- Suspension arrière-plan et interruption caméra : état réel, reprendre/
  réessayer/abandonner, pas de perte silencieuse ni reprise automatique
  dangereuse. États caméra refusée/absente, modèle en téléchargement/
  indisponible, lumière faible, pose perdue, calibration à refaire.
- Confirmations : réinitialiser calibration, supprimer uniquement vidéos,
  vider historique, vider toutes données, supprimer session. Expliciter
  exactement l'étendue, ce qui reste, l'irréversibilité. Annuler/Échap/
  fermer n'appliquent rien ; confirmer clairement nommé, action destructive
  séparée et double clic neutralisé. Montrer résultat réel et échec partiel,
  jamais un toast de succès si suppression non vérifiée.
- Import JSON : prévisualisation sessions, doublons, limite/rétention,
  fusion vs remplacement/restauration, calibration à refaire et absence
  de vidéos ; ne pas importer si annulation. Gérer fichier invalide,
  lecture, échec, conflit et succès. Export CSV/JSON et vidéo indépendants.
- Résultat partiel, sans record, sans replay, replay audio indisponible,
  données historiques sans vidéo, aucun succès/stat/historique,
  sélection condition comparable vide, données anciennes v1 conservées,
  défi VS incompatible/expiré si prévu, notifications et mises à jour
  PWA différées pendant le run. Installer PWA et offline selon état réel.
- Story 9:16, défi ami et partage natif/fallback : ne pas confondre
  représentation d'une sortie et nouvelle modal réellement présente ;
  montrer la carte générée et tester export/partage, annulation, absence
  d'API, pas de partage de données ou vidéo sans action explicite.

Créer une grille de couverture dans la revue ou un fichier distinct :
ID écran/état, entrée, sortie/retour, composants, variantes, fonctionnalité
source, capture avant/après, test, résultat, limite. Inclure les variantes
des trois modes sur calibration/direct/résultat, les cas sans données,
chargement et erreur, clair/sombre, palettes et tailles utiles. Pas de
composant uniquement décoratif qui simule une fonctionnalité non réelle.
Les vues de prototype antérieures étaient illustratives, pas du code livré.

## 6. Langage, confiance et sécurité

Ton français naturel, court, précis et respectueux ; tutoiement déjà
présent. Éviter infantilisation, culpabilisation, classement artistique,
emoji à la place d'un texte et formulations vagues. Exemples :
« Place-toi entièrement dans le cadre », « Reste immobile un instant »,
« Éclaire davantage ton corps », « L'analyse n'a pas pu démarrer.
Réessaie », « Ta session est enregistrée » seulement après preuve,
« Replay indisponible : ton score est conservé » si vrai,
« Compare tes résultats avec les mêmes réglages ». En direct, utiliser
une instruction réellement actionnable. Le message de confidentialité
est bref au point d'action, complet dans les réglages. Aucun upload,
compte, tracking, dépendance externe, analytics ou publicité ajoutés.
Pas de promesse d'anonymat absolu ou d'offline total si cache incomplet.

## 7. Accessibilité, responsive et performance

WCAG 2.2 AA comme cible ; COGA en complément. Contraste texte normal
4,5:1, grand texte 3:1, composants/états pertinents 3:1 ; contrôler
tous les thèmes, HUD et images extrêmes. Viser cibles tactiles 48–56 px
et au moins 44 px pour l'UX du produit (distinguer cette cible du minimum
WCAG AA de 24 CSS px et exceptions). Focus visible, ordre logique,
sémantique HTML, boutons natifs, labels et annonces utiles (pas chaque
frame), état aria, modals avec focus initial, confinement, Échap, inert
arrière-plan et retour au déclencheur, pas de piège clavier. Alternatives
aux graphiques, pas de couleur seule, reflow 320px/zoom 200 %, texte
agrandi et clavier virtuel, safe areas iOS/Android, paysage et portrait
sans couper les commandes. Caméra : préférence portrait expliquée,
pas de blocage sans issue. Tester reduced-motion, reduced-transparency
et contraste élevé, VoiceOver/TalkBack en terrain. Ne pas considérer
axe seul comme preuve de conformité.

Pas de régression de cadence d'analyse, latence, durée active, consommation,
mémoire, temps de démarrage ou stabilité. Privilégier CSS statique et
surface opaque au blur, mesurer sur la baseline et après ; réduire les
effets avant de dégrader le suivi. Préserver les mécanismes de worker,
freshness, suspension, arrêt caméra et service worker. Ne pas optimiser
à l'aveugle : coordonner L10, documenter mesures et environnement.
L'épreuve physique et les métriques exactes restent à confirmer.

## 8. Mise en œuvre proposée, lots AHF

AHF-0 — Baseline et revue des cinq Skills (P0) : inventaire, captures,
preuves, matrice d'arbitrage ; relever écarts entre note et code réel.
AHF-1 — Fondations et composants : tokens, arrondis, typographie,
navigation, cartes, boutons, modals, thèmes, états, règles de mouvement.
AHF-2 — Parcours essentiel : accueil, trois configurations, onboarding,
permission, calibration L6, direct, récupération, compte à rebours et
arrêt ; réduire les décisions sans casser les fonctions.
AHF-3 — Résultat, progression, historique, réglages, partage, neuf packs,
tous les dialogues/états ; cohérence et découvrabilité.
AHF-4 — Audit croisé final des cinq Skills, ajustements, recette, tests
utilisateurs volontaires et livraison vérifiée. Revoir le design system,
la mémoire et les plans avec preuves. L8/L9/L10 continuent selon leur
priorité de fiabilité et leurs dépendances ; l'intégration UI ne doit pas
introduire de course ou détériorer le diagnostic. Utiliser worktrees et
propriétaire unique par fichier si parallèle. Intégrer puis retester.

Procédure : git fetch et vérifier HEAD propre avant modifications,
conserver les changements locaux tiers, pas de force/reset destructif.
Modifier les sources index.template.html, styles/*.css et modules
nécessaires ; générer via npm run build, ne pas modifier uniquement les
artefacts générés. Ne pas changer le moteur, stockage, format export,
version de mesure ou architecture de sécurité pour une refonte. Les
changements de comportement proposés (navigation, replay par défaut,
etc.) nécessitent tests de migration et d'usage explicites. Pas de
nouvelle dépendance runtime sans décision. Ajouter tests ciblés aux
parcours, contrats de données et états. Produire commits logiques avec
preuve et synchroniser normalement la branche de travail.

## 9. Recette et définition de terminé

- Baseline avant et après, captures comparables (au moins 320, 390, 430
  CSS px portrait, paysage, desktop ; zoom 200 %), modes clair/sombre,
  navigation, calibration, direct, résultat et toutes les variantes ;
  revue humaine de débordements, contraste, hiérarchie, cohérence.
  Ressources réelles, données et caméras synthétiques identifiées.
- Lancer selon les instructions actuelles : npm run build, build:check,
  lint:modules, test:unit, test:py:static, test:mediapipe,
  test:resilience si pertinent ; python tests/_run_browser_ci.py --all
  et --prefix /ori-challenge/. Consigner commandes exactes, versions,
  SHA, codes de sortie, PASS/FAIL/SKIP/NOT_RUN. Les cas symlink Windows
  non élevé et test worker-cap sensible au timing ont des réserves
  documentées ; ne pas affaiblir une assertion juste pour obtenir PASS.
- Paquet réel sur commit propre, verify_release.py --expected-commit et
  check_browser_compat.py (3 moteurs × 2 chemins). Vérifier hors ligne,
  mises à jour, aucune requête externe, migration, état caméra, reprise,
  trois modes, export/import, suppression, multi-onglets L9 ; pas
  d'exposition de fichiers privés. Les tests headless ne sont pas un
  vrai iPhone/Android et la CI distante reste à constater.
- Mesurer la friction par tâches : première séance sans aide, retour
  utilisateur régulier, choisir autre mode, changer paramètre, refuser
  caméra puis reprendre, comprendre une erreur, retrouver replay,
  comparer stats et effacer uniquement des vidéos. Participants
  volontaires de profils variés (débutants, pratiquants, personnes peu
  familières du numérique, personnes avec besoins d'accessibilité),
  appareils physiques, consentement et collecte minimale hors app.
- Cibles proposées, pas des résultats ni des garanties : trouver comment
  démarrer en moins de 5 s ; départ régulier 1–2 interactions si prêt ;
  réussite première séance >=90 %, compréhension calibration >=95 %,
  SEQ >=6/7, SUS >=85/100, zéro suppression accidentelle lors des essais,
  zéro régression critique/majeure et WCAG 2.2 AA comme objectif.
  Préciser échantillon, protocole, limites et écarts ; ne pas prétendre
  certifier un pourcentage avec un échantillon insuffisant. Compter
  clics, retours, hésitations, erreurs, abandon et temps d'attente.
  Relever séparément friction UI et échec de détection/permission.
- Livrables agent : revue cinq Skills, matrice de couverture et décisions,
  design system actualisé, implémentation réelle, captures avant/après
  (hors Git si lourdes/privées), tests et rapports, mémoire/roadmap/status
  à jour, limites restantes. Conserver les preuves précédentes. Le
  propriétaire valide les choix structurants et la publication. La
  précision sur danse réelle, la validation culturelle et le déploiement
  ne sont pas déclarés terminés par une refonte graphique.

## 10. Références de méthode

Les principes ergonomiques ont été retenus en s'appuyant sur des guides
publics ; leurs recommandations doivent être adaptées au produit, pas
appliquées comme un style imposé. Les seuils numériques, palette, rayons
et ordre des lots sont des propositions de conception du projet.

- W3C, Making Content Usable for People with Cognitive and Learning
  Disabilities (note complémentaire aux WCAG) :
  https://www.w3.org/TR/coga-usable/
- W3C, Web Content Accessibility Guidelines 2.2 :
  https://www.w3.org/TR/WCAG22/
- Nielsen Norman Group, Ten Usability Heuristics :
  https://www.nngroup.com/articles/ten-usability-heuristics/
- Nielsen Norman Group, Progressive Disclosure :
  https://www.nngroup.com/articles/progressive-disclosure/
- Apple, Human Interface Guidelines (navigation, onboarding, accessibility,
  privacy, composants) : https://developer.apple.com/design/human-interface-guidelines/
- Microsoft Research, Guidelines for Human-AI Interaction :
  https://www.microsoft.com/en-us/research/project/guidelines-for-human-ai-interaction/

**Principe de clôture :** une application belle au premier regard,
compréhensible sans manuel, rassurante en difficulté, lisible en mouvement,
complète pour les utilisateurs avancés. Une identité forte, une interaction douce.
