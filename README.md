# Ori-Challenge · Fa’arapu

Application web de pratique ludique du ’ori tahiti : comptage estimé par caméra,
défis personnels, musique, mode Fun, progression et replays locaux. L’application
est une PWA en JavaScript natif avec MediaPipe embarqué. Aucun compte ni service
de calcul distant n’est nécessaire au fonctionnement prévu.

**État courant et limites : [docs/STATUS.md](docs/STATUS.md).**
Les mesures de caméra ne constituent pas une évaluation de la qualité artistique
ou technique de la danse. La précision sur de vrais pratiquants et la compatibilité
sur les téléphones cibles doivent être validées avec le [protocole terrain](docs/FIELD-VALIDATION.md).

## Démarrer en local

Prérequis : Git, Node.js 20 ou supérieur, Python 3.12. Les ressources applicatives
sont déjà dans le dépôt ; il n’y a pas de dépendances npm à installer.

```sh
git clone https://github.com/VaiariiTepa/ori-challenge.git
cd ori-challenge
npm run build
python -m http.server 8000 --bind 127.0.0.1
```

Ouvrir [http://localhost:8000/](http://localhost:8000/). Le service worker et la
caméra exigent un contexte sécurisé : localhost est accepté pour le développement.
Pour tester depuis un téléphone, utiliser un hébergement HTTPS. Une URL HTTP sur
l’adresse IP du PC ne remplace pas cette condition.

Les trois modes sont Challenge (tours/cadence), Rythmé (avec musique) et Fun
(points). Les unités, la durée, le profil et la version de mesure définissent les
comparaisons. Les anciennes sessions restent consultables ; une nouvelle version
de mesure ne réinterprète pas les scores historiques.

## Modifier les sources

| Source | Rôle |
|---|---|
| `index.template.html` | Structure et textes des écrans |
| `modules/` | Logique applicative, caméra, stockage, sessions et rendu |
| `styles/` hors `app.css` | Feuilles de style sources |
| `sw.template.js` | Installation, mise à jour et fonctionnement hors ligne |
| `package.json` | Version applicative et commandes |
| `build.js` | Empreinte des ressources et génération déterministe |
| `vendor/` et `assets/` | Modèles, runtime, polices et icônes locales |

Après une modification, lancer `npm run build`. Il régénère `index.html`,
`styles/app.css` et `sw.js`. Éditer les gabarits et sources, puis committer aussi
les trois sorties générées. `npm run build:check` détecte les sorties périmées.
La version affichée par l’application est injectée depuis `package.json`.

## Vérifier les changements

```sh
npm run test:ci
```

Cette commande vérifie le build, la syntaxe de tous les modules, les tests Node
auto-découverts et les audits statiques Python. Les tests de fautes utilisent des
données fictives ; ils ne modifient pas le profil d’un navigateur personnel.

Pour les scénarios Chromium :

```sh
python -m pip install -r requirements-dev.txt
python -m playwright install chromium
npm run test:browser:ci
python tests/_run_browser_ci.py --prefix /ori-challenge/
```

Le runner démarre et arrête son propre serveur local. Il vérifie le démarrage,
les parcours de données, les réglages, les modales, la version et le chargement
hors ligne du moteur. La CI exécute le socle à la racine et sous `/ori-challenge/`.
Sur une pull request ou un lancement manuel, un job exécute aussi la suite étendue.
Un parcours sauté est une validation incomplète, jamais un test passé.

Si Chromium est déjà disponible hors du cache Playwright, définir
`ORI_CHROMIUM_EXECUTABLE` avec le chemin absolu du véritable exécutable. Le runner
utilise ce chemin explicitement ; sans cette variable, il utilise le navigateur
installé par Playwright. Consigner sa version avec les résultats de validation.

Pour les scénarios navigateur étendus, notamment caméra synthétique, performance
et cycles de ressources :

```sh
python tests/_run_browser_ci.py --all
```

Pour utiliser un serveur déjà lancé, définir `ORI_BASE`, puis lancer
`npm run test:e2e`. La suite étendue reste distincte d’une validation sur téléphone.
Les commandes détaillées et l’état des preuves figurent dans
[docs/STATUS.md](docs/STATUS.md).

## Installation et hors-ligne

Une première visite en ligne et un téléchargement complet sont nécessaires.
Attendre l’état de préparation hors ligne avant de compter sur l’application en
mode avion. Le modèle Équilibré fait partie du téléchargement de base ; Précis se
télécharge à la demande. Les mises à jour doivent conserver un shell complet et
les modèles compatibles déjà acquis.

Le stockage navigateur peut être limité, effacé par l’utilisateur ou évincé par
le navigateur. Exporter régulièrement les données importantes. L’export JSON
contient les données de progression prévues par son format, **pas les vidéos**.
L’historique conserve les 200 sessions les plus récentes et cinq replays.
Les indicateurs cumulatifs restent distincts de cette fenêtre de consultation.

Voir [état hors ligne](docs/OFFLINE-STATUS.md) et
[données/confidentialité](docs/SECURITY-STATUS.md).

## Déployer

Préparer un paquet public séparé du dépôt avec `python tools/package_release.py --name candidate-040` après les tests. Publier uniquement le dossier `public/` du paquet en HTTPS, jamais le dépôt complet. Voir [la checklist de livraison](docs/RELEASE-CHECKLIST.md) pour les empreintes, les contrôles d'hébergement et le retour arrière.
La configuration Apache fournie doit être active si Apache est l’hébergeur ; sur
un autre serveur, appliquer les en-têtes et types MIME équivalents. Vérifier
notamment WASM (`application/wasm`), les modules JS et la CSP du Worker.

Avant une diffusion : vérifier les parcours sur iPhone/Safari et Android/Chrome,
la mise à jour depuis la version précédente, le mode avion et la restauration
d’une sauvegarde. Renseigner les URL absolues des métadonnées sociales pour le
domaine réellement publié. Aucune URL de production n’est présumée par ce dépôt.

## Contribuer et reprendre le travail

**Agent local : lire [AGENTS.md](AGENTS.md), puis la [mémoire projet](docs/PROJECT-MEMORY.md) et la [mission détaillée de reprise](docs/LOCAL-AGENT-HANDOFF.md).** Reprendre la branche de la PR #1 après vérification de son état réel, pas la branche par défaut.

Lire [CONTRIBUTING.md](CONTRIBUTING.md), puis [l’état courant](docs/STATUS.md).
La [roadmap](docs/ROADMAP.md) sépare les travaux techniques et les validations
terrain. Les anciens rapports d’audit sont des instantanés datés.

Les ressources tierces et leur provenance sont inventoriées dans
[THIRD_PARTY.md](THIRD_PARTY.md). La licence générale du code applicatif reste à
définir par son propriétaire ; les ressources tierces conservent leurs conditions.

### Contrôles complémentaires

Après préparation d'un paquet, utiliser le [vérificateur d'intégrité et
le test de compatibilité](docs/RELEASE-CHECKLIST.md#vérifier-le-paquet-avant-transfert-et-tester-les-moteurs).
La [revue du guidage de calibration](docs/CALIBRATION-PEDAGOGY.md) documente
les améliorations de contenu à intégrer et à valider avec un enseignant.
