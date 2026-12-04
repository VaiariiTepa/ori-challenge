# Fonctionnement hors ligne

Référence opérationnelle : [STATUS.md](STATUS.md).
L’ancien état, qui comportait des affirmations trop larges sur un premier accès
sans réseau, est conservé comme [archive](archive/OFFLINE-STATUS_avant_2026-12.md).

## Contrat utilisateur

Une première visite **en ligne** et le téléchargement complet des ressources sont
nécessaires. Un navigateur vierge ne peut pas ouvrir une URL distante hors ligne
sans en avoir acquis les fichiers au préalable. L’état affiché dans l’application
doit refléter les ressources réellement disponibles dans ses caches.

| Situation | Comportement attendu |
|---|---|
| Première visite, aucun fichier acquis, réseau absent | Application indisponible ; pas de promesse de premier accès magique |
| Shell et modèle Équilibré complètement acquis | Démarrage et traitement locaux possibles hors ligne |
| Modèle Précis jamais acquis | Connexion nécessaire pour le télécharger |
| Modèle Précis acquis et compatible | Modèle conservé au changement de shell et disponible hors ligne |
| Module de démarrage manquant pendant une mise à jour | Installation refusée ; l’ancien service worker reste utilisable |
| Quota ou suppression des données du site | Disponibilité à vérifier de nouveau ; message exact et récupération explicite |

## Architecture

Le build découvre les modules applicatifs et produit le shell, son empreinte et
le service worker. Les ressources indispensables ne sont pas traitées comme des
assets facultatifs. Les fichiers optionnels n’autorisent pas un faux état « prêt »
pour le chemin principal.

Le cycle de vie des modèles est distinct de celui du shell. Les modèles sont
servis localement depuis le dossier vendor versionné ; un changement de runtime
ou de contenu du modèle demande une décision explicite de compatibilité et un
test de mise à jour. Ne pas supprimer les modèles encore utilisés par une autre
version active sans stratégie de migration.

Le modèle full reste exclu du téléchargement initial afin de limiter sa taille.
Les ressources de base représentent environ 30 Mo non compressés au commit audité,
auxquels full ajoute environ 9,4 Mo. Les volumes réellement transférés dépendent
de l’hébergement et doivent être mesurés sur le réseau cible.

## Vérification automatisée et terrain

`python tests/_run_browser_ci.py` vérifie le cache, recharge hors ligne et charge
le modèle. Le contrat de disponibilité accepte le client Worker ou le traitement
principal. La même suite tourne à la racine et dans un sous-chemin.

Les tests Node injectent notamment l’absence d’un module indispensable et une
mise à jour avec modèle optionnel acquis. Les résultats exécutés sont consignés
dans STATUS.md ; les tests navigateur ne prouvent pas la précision sur danse.

Sur un vrai téléphone : attendre la préparation, activer le mode avion, recharger,
faire une session et vérifier le replay. Refaire le parcours après une mise à
jour, avec lite et full, puis après un téléchargement interrompu. Tester aussi
l’éviction et la suppression volontaire des données du site.
