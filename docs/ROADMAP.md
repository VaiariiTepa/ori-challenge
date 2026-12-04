# Roadmap · Ori-Challenge

État opérationnel : [STATUS.md](STATUS.md). Référence de l’audit de décembre :
`7f496323eac3d5d1d565b59ccc7683e938c1245b`. Les anciennes estimations, listes
d’anomalies et mentions de fermeture sont conservées dans
[la roadmap historique](archive/ROADMAP_avant_2026-12.md).

## Phase de fiabilisation 0.4

| Lot | Objectif | Registre |
|---|---|---|
| L0 | CI sur les branches de travail, tests navigateur et résultats exacts | QA-01/02/03/04 |
| L1 | Données récupérables, imports explicites et parcours préparés | DATA-01 à 06, UX-00/02/03/04/05 |
| L2 | Installation complète et modèles hors ligne durables | SW-01/02 |
| L3 | Comptage, fraîcheur des poses et interruptions cohérentes | POSE-01 à 07, QA-05 |
| L4 | Défis comparables, progression lisible, orientation et accessibilité | UX-01/06/07 |

Le statut de chaque ID et les vérifications réalisées sont dans STATUS.md.
« Implémenté » ne signifie pas « validé sur tous les téléphones ».

## Validation avant diffusion large

- Constituer un premier corpus de 40 à 60 séquences autorisées, annotées avec
  plusieurs pratiquants et un enseignant de ’ori. Mesurer cycles vrais, manqués
  et faux positifs par cadence et condition, pas seulement une moyenne globale.
- Tester calibration lente, accélération, décélération, arrêt, sortie de cadre,
  réacquisition, bruit et différentes distances/tenues/lumières.
- Consigner les versions d’un iPhone/Safari, d’un Android courant et d’un
  Android plus modeste. Vérifier caméra, audio, reprise et autonomie.
- Valider installation puis mode avion, téléchargement interrompu et mise à
  jour depuis une ancienne version, avec le modèle Précis déjà téléchargé.
- Vérifier VoiceOver/TalkBack, clavier, agrandissement du texte, paysage tactile
  et réduction des animations.
- Vérifier l’hébergement réel : HTTPS, types MIME, CSP des Workers et ressources
  publiées. Le serveur de test ne certifie pas cette configuration.

## Produit et décisions humaines

Une démonstration pédagogique et une relecture des termes culturels doivent être
validées et créditées par leurs contributeurs. Les mesures de cadence restent
distinctes d’une évaluation artistique. Le choix de licence du code et le domaine
de production appartiennent au propriétaire du projet.

Une fois la fiabilité documentée, prioriser les améliorations d’usage à partir
des observations des pratiquants. Conserver la base locale et simple tant qu’elle
répond aux besoins ; les fonctions nouvelles doivent avoir un critère mesurable.
