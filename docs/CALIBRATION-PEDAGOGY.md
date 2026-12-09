# Calibration et accompagnement du fa'arapu

État : **intégrée au runtime** par le lot L6 (commit `1f0d097`, textes
partagés dans `modules/cal-constants.js`, guide rendu par
`camera-controller.js`, messages harmonisés des trois modes, test
`tests/test-calibration-pedagogy.js`). Preuves locales dans STATUS.md.
Cela ne vaut toujours pas validation par un enseignant de 'ori Tahiti :
la relecture culturelle des formulations reste ouverte.

## Constats vérifiés

- Le guide de l'écran calibration est bien rempli dynamiquement : voir
  [camera-controller.js](../modules/camera-controller.js), CALIBRATION_STEPS
  et renderCalibrationGuide(). La liste HTML vide au chargement n'est pas
  en elle-même un défaut.
- Les repères 1 et 3 répètent les conseils de cadrage ; il manque une consigne
  explicite d'immobilité avant de commencer le mouvement. Les textes initiaux
  de Challenge, Fun et Rythmé invitent à faire trois mouvements avant que le
  cadrage et le signal aient été validés.
- Les constantes communes visent cinq cycles (TARGET_CYCLES), avec un minimum
  de trois (MIN_CYCLES) selon le délai et la qualité du signal ; le progrès
  peut donc être 3/5 sans que l'utilisateur comprenne pourquoi il doit
  continuer. La fin est automatique et n'est pas garantie à trois.
- Le tutoriel initial explique déjà que le score ne mesure pas la qualité
  artistique. Conserver cette distinction dans tous les parcours.

Sources : [onboarding.js](../modules/onboarding.js),
[cal-constants.js](../modules/cal-constants.js),
[calibration.js](../modules/calibration.js),
[challenge.js](../modules/challenge.js), [fun.js](../modules/fun.js),
[rythme.js](../modules/rythme.js).

## Les quatre repères proposés

| Étape | Texte utilisateur |
|---|---|
| 1. Installe | Pose ton téléphone de façon stable. Choisis un espace dégagé et ajuste le recul pour voir ta tête et tes pieds. |
| 2. Cadre | Oriente-toi face à la caméra, avec une lumière régulière. Suis les indications si tu dois avancer ou reculer. |
| 3. Attends | Reste immobile un instant, jusqu'au signal qui t'invite à commencer. |
| 4. Calibre | Fais des fa'arapu naturels et réguliers, à une vitesse confortable. Vise 5 cycles et attends « Calibration réussie ». |

Note sous le guide : « Un cycle correspond ici à un tour complet estimé par
le compteur. Trois cycles peuvent suffire selon la stabilité du signal ; la
calibration définit un repère pour cet appareil et ne juge pas ta danse. »

Les consignes de placement sont destinées au fonctionnement de la caméra ;
elles ne constituent pas des prescriptions de technique de danse. Ne pas
imposer une amplitude extrême, une vitesse maximale, une posture universelle
ou un nombre de tours obligatoire pour apprendre le geste.

## Messages d'état à harmoniser

| Situation | Message proposé |
|---|---|
| Initialisation | Préparation de la caméra et de l'analyse. Attends le signal avant de commencer. |
| Cadrage incorrect | Ajuste ta position pour voir ta tête, tes hanches et tes pieds dans le cadre. |
| Sujet trop petit | Rapproche-toi un peu, tout en gardant ton corps entier dans le cadre. |
| Angle | Place-toi davantage face à la caméra. |
| Lumière | Éclaire ton corps de façon régulière et évite une fenêtre lumineuse derrière toi. |
| Pose instable | Reste immobile un instant : on prépare ton repère de mouvement. |
| Apprentissage autorisé | C'est parti ! Vise 5 fa'arapu réguliers et confortables, jusqu'au message de réussite. |
| Signal irrégulier | Le signal n'est pas assez régulier. Recommence tranquillement avec des mouvements naturels. |
| Aucun cycle retenu | Aucun cycle exploitable détecté. Vérifie le cadrage et la lumière, puis réessaie sans forcer. |
| Réussite | Calibration réussie ! Prépare-toi au départ. |
| Départ mains levées | Si tu as déjà une calibration valide, tu peux lever les mains pour partir. Sinon, suis d'abord les étapes de calibration. |

Pour Challenge et Rythmé, le suffixe mains libres reste conditionnel à une
calibration valide. Fun ne doit pas afficher de raccourci non disponible.
Ne pas annoncer une erreur précise de geste lorsque le signal n'est pas
exploitable : le cadrage, la lumière et la fréquence d'analyse peuvent aussi
être en cause. Ne pas injecter des messages au rythme des frames ; préserver
les temporisations, la lisibilité et les annonces d'accessibilité.

## Apprentissage pour un débutant

Un fa'arapu est présenté dans le glossaire comme un mouvement circulaire et
continu des hanches. Proposer un lien de retour vers le tutoriel avant la
première session et une courte séance de familiarisation sans objectif de
performance. La démonstration de la technique et les formulations en reo
Tahiti doivent être préparées avec une personne enseignante de 'ori, sans
inventer de geste, de règle artistique ou de traduction non validée. Prévoir
une démonstration autorisée, utilisable hors ligne si elle est ajoutée au
produit. Une douleur, un vertige ou un inconfort justifie l'arrêt de la séance.

## Mise en œuvre pour l'agent disposant du checkout

1. Faire un inventaire des textes et tests existants. Harmoniser les messages
   dans camera-controller.js et onboarding.js, ainsi que les chemins de
   démarrage, de cadrage, d'apprentissage et de reprise des trois modes.
   Déduire les valeurs 3 et 5 de CAL.MIN_CYCLES et CAL.TARGET_CYCLES si
   une interpolation commune est pertinente, plutôt que dupliquer les seuils.
2. Ne modifier ni la fenêtre d'immobilité, ni les critères du compteur,
   ni les règles de validation de calibration, ni la version des mesures
   pour une correction de texte. Ne pas ajouter de collecte de données.
3. Si un guide permanent est ajouté, vérifier le DOM dans les trois modes
   après acceptation de l'introduction caméra. Ne pas contourner l'autorisation
   caméra pour rendre un test artificiellement vert.
4. Rechercher les tests qui comparent exactement des anciens messages.
   Mettre à jour leurs attentes sans affaiblir les contrôles de comportement.
5. Régénérer tous les artefacts avec npm run build. Vérifier npm run test:ci,
   la suite Chromium étendue, et les scénarios racine/sous-dossier. Le hash de
   cache doit changer si un fichier applicatif change.
6. Sur appareils : vérifier que chaque message reste lisible à 320 px, que
   le guide ne masque ni la caméra ni les contrôles, que les annonces ne
   se répètent pas excessivement, et que la progression 3/5 est comprise.
   Faire relire le contenu pédagogique et culturel avant diffusion.

Ce lot documente des textes prêts à adapter, mais ne prétend pas avoir
modifié l'interface ni mesuré la compréhension des utilisateurs.
