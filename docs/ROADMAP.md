# Roadmap active · Ori-Challenge v0.4.0

Actualisation du relais : 9 décembre 2026. État : [STATUS.md](STATUS.md),
mémoire : [PROJECT-MEMORY.md](PROJECT-MEMORY.md), exécution :
[LOCAL-AGENT-HANDOFF.md](LOCAL-AGENT-HANDOFF.md). Base de l'audit :
7f496323eac3d5d1d565b59ccc7683e938c1245b. Branche de travail
fix/fiabilisation-audit-2026-12, [PR #1](https://github.com/VaiariiTepa/ori-challenge/pull/1).
Dernier snapshot technique avant relais : f420fa3. Vérifier le HEAD réel.
Les [anciens plans](archive/ROADMAP_avant_2026-12.md) restent historiques.

## Lots de fiabilisation réalisés

| Lot | Objectif / IDs | État |
|---|---|---|
| L0 | CI, tests et preuves — QA-01/02/03/04 | Implémenté ; CI distante à rétablir |
| L1 | Données, imports et parcours — DATA-01 à 06, UX-00/02/03/04/05 | Implémenté, tests historiques locaux |
| L2 | Installation complète, modèle hors ligne — SW-01/02 | Implémenté, tests historiques locaux |
| L3 | Comptage, poses fraîches, interruptions — POSE-01 à 07, QA-05 | Implémenté, tests synthétiques et navigateur |
| L4 | Défis, statistiques et accessibilité — UX-01/06/07 | Implémenté, tests historiques locaux |
| L4a | Paquet public et évaluation terrain | Implémenté, 8 tests de fixtures ; vrai paquet à produire |
| L4b | Vérificateur, banc multi-navigateurs, spécification pédagogique | Implémentation outils, 15 tests de fixtures ; scénarios réels et UI pédagogique ouverts |

Les 28 constats du registre sont traités en code. Les états de tests complets
sont ceux du snapshot indiqué dans STATUS.md, et non une nouvelle exécution.
La PR n'est pas fusionnée. Aucune certification de précision sur danse réelle.

## Priorités actives et ordre de reprise

| Lot / priorité | Travail | Dépendance | Critère de sortie | État |
|---|---|---|---|---|
| L5 / P0 | Clone correct, ressources réelles, baseline Node/Python/Chromium, CI | Accès local | Commandes et codes de sortie, SHA testé, blocages classés | Validé localement le 9 déc. 2026 sur `eaa37e7` (Windows, Playwright 1.62) ; réserve : 2 cas symlink SKIP sous Windows non élevé |
| L6 / P1 | Pédagogie intégrée aux trois modes et tutoriel | L5 ; [spécification](CALIBRATION-PEDAGOGY.md) | Guide 4 repères, 5 cycles cible / 3 minimum, messages/action, tests UI et build | Validé localement (commit `1f0d097`) ; relecture culturelle ouverte |
| L7 / P1 | Paquet réel, intégrité, 6 scénarios navigateur | L5, commit propre ; [livraison](RELEASE-CHECKLIST.md) | Paquet vérifié, résultats distincts Chromium/Firefox/WebKit × 2 chemins, refus skip | Validé localement (paquet `edfe02f`, matrice 6/6) ; WebKit headless ≠ Safari réel |
| L8 / P2 | Diagnostic technique exportable sans données superflues | L5, contrat privacy | Export opt-in local, liste blanche, tests données privées et réseau | Implémenté et testé le 11 déc. (`367bdba`, [DIAGNOSTIC.md](DIAGNOSTIC.md)) ; reste : essai sur téléphone réel |
| L9 / P1/P2 | Concurrence multi-onglets (reproduction avant correctif) | L5, isolation des modifications storage | Matrice partagée, suppression/purge/import/écriture cohérents, défauts confirmés corrigés | Défaut reproduit et corrigé le 11 déc. (`05d8ae0`) ; Chromium seulement ; upgrade IDB, quota, SW à deux onglets, Firefox/WebKit restent à couvrir |
| L10 / P2 | Profilage adaptatif et optimisation démontrée | L5, idéalement L8 | Mesures comparables, régressions moteur/score absentes ; pas de seuil baissé sans preuve | À mesurer |
| L11 / barrière de diffusion | Appareils, corpus, culture, sécurité et hébergement | L5–L10 selon impact, décisions propriétaire | Preuves terrain, paquet de préproduction vérifié, autorisations/licences et CI | Ouvert ; humain + agent |

L5 ouvre les autres lots. L6/L7 peuvent être menés en parallèle sur des
worktrees distincts, puis intégrés et retestés. L9 devient prioritaire P1
si un défaut de perte/réapparition des données est reproduit. L10 n'est pas
une obligation de changer le moteur si le profilage ne justifie aucun gain.
Toute nouvelle régression P1 reproductible prime sur une extension visuelle.
Les critères détaillés et la recette sont dans la consigne de reprise.

## Refonte UI/UX Ahi Flow — direction retenue

Référence : [AHI-FLOW-UI-UX.md](AHI-FLOW-UI-UX.md). Décision du propriétaire
du 9 décembre 2026 : Ahi Performance adouci, formes arrondies inspirées
d'iOS, ergonomie à faible charge cognitive, confiance et personnalité.
Ne pas confondre direction retenue et réalisation effective.

| Lot | Travail | État |
|---|---|---|
| AHF-0 | Baseline des parcours et confrontation indépendante des cinq Skills locaux ; arbitrage documenté | Implémenté : baseline 8 profils sur `81e2f26`, quatre revues reçues sur cinq, matrice dans [AHI-FLOW-SKILLS-REVIEW.md](AHI-FLOW-SKILLS-REVIEW.md) ; revue Impeccable en cours |
| AHF-1 | Tokens, composants arrondis, navigation, thèmes et mouvement accessible | Implémenté, validé localement (build, 58 suites / 1 537 assertions, 8 scénarios navigateur) |
| AHF-2 | Accueil, trois modes, caméra, calibration, direct et récupération | Implémenté : accueil, configurations, calibration (affichage), compte à rebours, direct ; D05/D21 appliqués le 11 déc. (`d36e733`) |
| AHF-3 | Résultats, progression, historique, réglages, fenêtres et partage | Implémenté : résultat, progression, historique, réglages, packs ; sprite SVG fait le 11 déc. (D22) |
| AHF-4 | Revues croisées finales, tests, mesures de friction et paquet vérifié | En cours : D05/D21/D22 appliqués et recettés (Chromium, captures v2) le 11 déc. ; restent revue finale des cinq Skills sur le poste, mesure de friction, paquet + matrice cross-browser, terrain |

Coordonner ces lots avec L8/L9/L10 ; préserver les preuves L5/L6/L7 et
les contrats techniques. L11 demeure nécessaire pour la validation humaine
et la diffusion. Aucun changement de moteur ou de données implicite.

## Validation avant diffusion large

- Protocole pilote [48 essais](FIELD-VALIDATION.md) : appareils, scénarios,
  modèles et plusieurs pratiquants ; mesures indépendantes, invalides
  conservés, aucune vidéo obligatoire. Si nécessaire, corpus autorisé avec
  annotation temporelle pour distinguer faux positifs et cycles manqués.
- Calibration lente/accélération/décélération/arrêt/reprise, sortie du cadre,
  bruit, distances et lumières ; cibles historiques à confirmer avant essais.
- iPhone/Safari et deux Android de capacités différentes, caméra/audio,
  interruptions, installation et autonomie, VoiceOver/TalkBack, zoom,
  clavier, paysage, mouvements réduits.
- Mode avion après téléchargement complet, téléchargement interrompu,
  mise à jour depuis une version précédente, Précis déjà acquis, restauration.
- Hébergement HTTPS de test réel : CSP du document et Worker, types MIME,
  cache, trafic et fichiers privés absents. Pas de publication du clone.
- Autorisations des ressources, licence de l'application, choix du domaine,
  métadonnées sociales, relecture par un enseignant et accord de diffusion.

## Gouvernance de la roadmap

Statuts recommandés : À faire / En cours / Implémenté non testé / Validé
localement (SHA et environnement) / Bloqué (raison) / Terrain à faire /
Validé sur terrain (preuves). Ne jamais remplacer « non exécuté » par « validé ».
Actualiser ce fichier, la mémoire et STATUS après chaque lot ; conserver
les preuves historiques. Préférer les petites corrections justifiées aux
réécritures, conserver la simplicité locale et séparer pratique ludique et
jugement artistique. Pas de fusion ou déploiement automatique tant que la
validation de diffusion n'est pas décidée.
