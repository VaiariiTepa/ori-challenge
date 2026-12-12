# Préparer une livraison sûre

Le dépôt Git complet n'est pas un répertoire de publication. Même si Apache
applique correctement .htaccess, une configuration différente ou désactivée
peut exposer des fichiers de développement. Publier seulement le paquet
public préparé par l'outil ci-dessous, sur un environnement de test HTTPS
avant toute production.

## Préparation locale

Depuis un checkout du commit candidat, sans travail non committé :

~~~sh
npm run build:check
npm run test:ci
python -m pip install -r requirements-dev.txt
python -m playwright install chromium
python tests/_run_browser_ci.py --all
python tests/_run_browser_ci.py --prefix /ori-challenge/
python tools/package_release.py --name candidate-040
~~~

Le dernier outil vérifie à nouveau le build, refuse un checkout avec des
changements visibles par Git, puis utilise la liste SHELL générée et une
liste restrictive de chemins autorisés. Le modèle Full est ajouté au paquet
sans être ajouté au précache. Un module, un fichier WASM, un modèle ou un
actif statique explicitement requis absent entraîne un refus. Les liens
symboliques, chemins inattendus et collisions de noms de livraison sont
refusés. En cas de nouvelle famille de ressources, mettre à jour cette
liste et ses tests plutôt que copier tout le dépôt.

Le paquet se trouve dans output/candidate-040/ :
- public/ : seuls les fichiers de cette arborescence sont à téléverser.
- SHA256SUMS : empreintes des octets effectivement copiés, chemins relatifs
  à public/. Par exemple sous Linux, depuis public/, exécuter
  sha256sum -c ../SHA256SUMS.
- RELEASE.json : version, SHA Git de la source et nombre de fichiers.
- THIRD_PARTY.md et MEDIAPIPE-PROVENANCE.md : registre de provenance à
  conserver avec le paquet hors du webroot. Ils ne remplacent pas les
  notices et licences de distribution des composants tiers.

Ne pas utiliser un dossier partiellement créé si le processus a été interrompu.
Ne pas modifier les sources pendant l'empaquetage. Garder le précédent paquet
et la trace du déploiement. Ce paquet n'est pas une sauvegarde utilisateur et
ne contient aucune donnée de pratique. Ne jamais copier output/ lui-même,
le dossier .git, des exports, replays, journaux, clés ou fichiers .env.

## Contrôles sur l'hébergement HTTPS de test

| Contrôle | Résultat attendu |
|---|---|
| URL réelle et chemins relatifs | Démarrage à la racine prévue ou au sous-chemin ; pas de redirection imprévue |
| index.html et sw.js | HTTP 200, revalidation du cache (pas d'immutabilité du shell) |
| JS / MJS / WASM / manifest | MIME compatibles ; WASM application/wasm, pas de page HTML de repli |
| Worker MediaPipe | CSP propre à sa réponse avec connect-src 'self' et script-src compatible WASM |
| Page principale | frame-ancestors 'none' dans le header HTTP, X-Frame-Options DENY, nosniff |
| Permissions | Caméra limitée à self ; microphone et géolocalisation désactivés selon configuration |
| Transport | HTTPS valide ; HSTS selon la configuration effective de production |
| Fichiers non publics | .git/config, package.json, build.js, docs/, tests/, tools/, .env : absence (403/404), aucun listing |
| Trafic réseau | Aucun envoi de frames ou de landmarks ; vérifier le réseau navigateur pendant les modes |
| Mode avion et mise à jour | Essai complet après préparation ; N-1 vers N sans perte du modèle Full ni profil |

Inspecter réellement les réponses GET et les outils réseau du navigateur ; un
test sur localhost ne prouve pas les en-têtes de l'hébergeur. Si l'hébergeur
n'est pas Apache, configurer des règles équivalentes à .htaccess. GitHub Pages
et d'autres hébergements statiques n'appliquent pas .htaccess : les en-têtes
manquants ne sont pas à considérer validés.

## Décision de livraison et retour arrière

Ne pas fusionner ou publier uniquement parce que le script d'empaquetage
réussit. Contrôler la CI du commit, le [protocole terrain](FIELD-VALIDATION.md),
les notices et autorisations des ressources, le domaine et les métadonnées
sociales. Tester l'historique et les sauvegardes v1/v2/v3 sans données réelles.
La migration IndexedDB v3 peut empêcher une ancienne version d'ouvrir une
base déjà migrée : ne jamais promettre un rollback de données transparent.
En cas d'incident, suspendre la diffusion, préserver les données, analyser la
compatibilité et préférer une correction en avant à un retour aveugle.
Aucun déploiement ni vérification d'un domaine réel n'a été exécuté dans ce lot.

## Vérifier le paquet avant transfert et tester les moteurs

Depuis le checkout candidat, après préparation du paquet :

~~~sh
python tools/verify_release.py output/candidate-040
python -m playwright install chromium firefox webkit
python tools/check_browser_compat.py output/candidate-040
~~~

Passer si possible le SHA complet de confiance à --expected-commit pour les
deux commandes de vérification. Conserver le manifeste SHA256SUMS original
issu de la préparation ; si les fichiers et le manifeste sont remplacés
ensemble, le vérificateur n'authentifie pas la livraison.

Le vérificateur refuse également tout fichier ou dossier supplémentaire
dans public/, les liens symboliques, les empreintes manquantes/dupliquées et
les métadonnées incohérentes. Le test multi-navigateurs sert **uniquement**
le dossier public/ du paquet, sur loopback, et attend la fin des transitions
avant de vérifier les écrans. Il est volontairement limité à la navigation,
sans accès caméra. Il complète et ne remplace pas la suite Chromium étendue.
WebKit headless ne signifie pas Safari sur un iPhone réel.

La matrice comporte six cas par défaut. Pour afficher le plan sans navigateur :

~~~sh
python tools/check_browser_compat.py --list
~~~

On peut cibler --engine webkit --prefix /ori-challenge/ par exemple.
Un navigateur manquant compte comme FAIL (ou NOT RUN global si l'import de
Playwright échoue), pas comme PASS. Le runner reste manuel jusqu'à une
première exécution réelle concluante et une décision sur le coût CI.
