# Contribuer à Ori-Challenge

## Point d’entrée

Lire [AGENTS.md](AGENTS.md), [la mémoire](docs/PROJECT-MEMORY.md), [la consigne de reprise locale](docs/LOCAL-AGENT-HANDOFF.md), puis [docs/STATUS.md](docs/STATUS.md) et vérifier le commit de départ. Les anciens
audits indiquent leur date et ne constituent pas une liste de bugs actuels.
Le registre de décembre 2026 utilise les IDs POSE, DATA, SW, UX et QA.

## Une correction vérifiable

1. Reproduire le comportement observé et préciser son impact.
2. Ajouter un test utile lorsque le comportement touche données, comptage,
   cycle de session ou cache. Éviter les tests qui recopient l’implémentation.
3. Corriger les sources, puis exécuter les tests ciblés.
4. Régénérer avec `npm run build` et exécuter `npm run test:ci`.
5. Vérifier les parcours navigateur concernés. Noter explicitement les tests
   indisponibles, sautés ou dépendants d’un appareil physique.
6. Décrire la migration, les effets sur les données et les limites dans la PR.

Les modifications de définition des scores portent une version de mesure.
Les imports anciens conservent leurs unités et leur version ; ne pas mélanger
des records calculés selon des règles différentes.

## Travail de plusieurs développeurs ou assistants

Utiliser des branches ou worktrees distincts et partager les contrats avant de
modifier `storage.js`, `challenge.js`, `rythme.js` ou `fun.js` en parallèle.
La personne qui intègre exécute la suite sur le résultat combiné : des suites
vertes isolées ne prouvent pas que l’intégration est correcte.

Pour passer le relais, transmettre le commit, les fichiers modifiés, les IDs,
les commandes réellement exécutées, les résultats et les validations restantes.
Ne pas conclure « zéro anomalie » à partir d’une lecture ou d’un test sauté.

## Données de test et ressources

Utiliser des profils fictifs. Ne pas committer de vidéos de personnes, de
sauvegardes personnelles ou de secrets. Les séquences de validation terrain
nécessitent l’accord des participants et un périmètre de conservation explicite.

Pour les ressources embarquées, conserver provenance, version et empreinte.
La suppression ou mise à jour d’un modèle doit être accompagnée d’un test de
migration du cache et d’un contrôle des deux chemins de traitement.
