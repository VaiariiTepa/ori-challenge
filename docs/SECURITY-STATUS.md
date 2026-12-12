# Données et confidentialité

Le statut de validation est dans [STATUS.md](STATUS.md). Les conclusions anciennes
sont conservées dans [l’archive](archive/SECURITY-STATUS_avant_2026-12.md) ; leurs
mentions « fermé » ne valent pas validation actuelle de toutes les plateformes.

## Données locales

Le code traite les images sur l’appareil avec MediaPipe embarqué. Les replays
utilisent IndexedDB et peuvent être désactivés. Les sessions/progressions disposent
d’une récupération entre stockage durable et lecture synchrone, avec des marqueurs
de suppression pour respecter les effacements explicites.

Les écritures et suppressions renvoient un état exploitable par l’interface.
Une erreur localStorage n’est pas assimilée à un quota vidéo IndexedDB ; un
effacement partiel ne doit pas être présenté comme total. Les replays sont bornés
à cinq avec une éviction coordonnée à la sauvegarde du nouveau fichier.

L’historique conserve les 200 sessions les plus récentes. La progression cumulative
et sa durée sont distinctes de cette fenêtre. Les actions d’effacement indiquent
leur portée ; la purge complète doit inclure les réglages, noms, calibration,
progression et replays et signaler les opérations qui n’ont pas abouti.

## Sauvegardes et import

Les imports passent par une validation de taille, de format, de champs et de
valeurs. Les modes, unités et versions de mesures sont conservés. Une restauration
complète est distincte d’une fusion de sessions. Annuler ou Échap ne doit jamais
déclencher une importation.

Une calibration d’un autre appareil n’est pas automatiquement considérée comme
valide. Les vidéos ne sont pas incluses dans l’export JSON. Les sauvegardes
contiennent des informations de profil et de pratique : conserver et transmettre
uniquement celles que l’utilisateur souhaite partager.

## Réseau et hébergement

Les ressources runtime sont locales. La CSP du document limite les destinations
et l’analyse possède une garde réseau sur les chemins MediaPipe. Une CSP meta ne
remplace pas les en-têtes HTTP du Worker. La configuration Apache du dépôt n’a
d’effet que si elle est appliquée par l’hébergement choisi.

Une vérification du trafic et des en-têtes sur le site effectivement publié reste
nécessaire avant de conclure sur cet hébergement. Les diagnostics proposés sont
locaux ; aucun service de télémétrie ni compte n’a été ajouté par la fiabilisation.

## Contrôles à conserver

- Tester les erreurs de quota et les transactions annulées avec données fictives.
- Vérifier restauration, fusion, suppression et redémarrage après écriture partielle.
- Conserver l’usage de textContent pour les textes importés et valider les URLs de défis.
- Garder les empreintes et provenances des ressources tierces.
- Vérifier caméra, partage système, effacement et reprise sur Safari/iOS et Android.

La liste décrit les contrats à maintenir ; seule une exécution attachée à une
version constitue une preuve de test sur un environnement donné.

## Périmètre de publication

Ne pas servir un clone Git complet. Préparer le paquet public avec
[package_release.py](../tools/package_release.py) et suivre la
[checklist de livraison](RELEASE-CHECKLIST.md). Les rapports, tests, sources
de build et fichiers privés ne font pas partie du webroot. Les essais avec
pratiquants utilisent le [protocole terrain](FIELD-VALIDATION.md) : aucun
replay, nom ou donnée personnelle ne doit être committé sur GitHub.
