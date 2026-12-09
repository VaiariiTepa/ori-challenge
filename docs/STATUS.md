# État de la fiabilisation · version 0.4.0

Référence de l’audit : `7f496323eac3d5d1d565b59ccc7683e938c1245b`.
Travaux de décembre 2026 sur la branche `fix/fiabilisation-audit-2026-12`.
Ce document remplace les affirmations d’état des rapports historiques, conservés
pour leur contexte. Il décrit le code livré, les preuves automatisées et les
validations qui nécessitent encore des appareils et des pratiquants.

## Registre des 28 constats

Les 28 corrections ci-dessous sont implémentées. Les tests synthétiques et les
simulations d’erreurs vérifient des contrats précis ; ils ne certifient ni la
précision sur danse réelle ni toutes les politiques de stockage des navigateurs.

| ID | Correction livrée | Vérification principale |
|---|---|---|
| POSE-01 | Filtre du compteur adapté à l’accélération après calibration lente ; calibration versionnée | `test-motor-v2.js`, `test-calibration.js` |
| POSE-02 | Échéances conservant le reliquat temporel pour viser 24 analyses/s en moyenne | `test-motor-v2.js`, `test-worker-cap.py` |
| POSE-03 | Même consommation de pose fraîche en Worker et sur le fil principal ; âge et cache explicites | `test-c-modes-lifecycle.js`, `test-motion-mode-integration.js` |
| POSE-04 | Pause caméra intégrée à la suspension de session, de calibration et des médias | `test-c-visibility.js`, `test-c-session-loops.js`, `test-camera-resilience.py` |
| POSE-05 | Fenêtre de pic corrigée ; moyenne fondée sur le temps actif du run ; mesures versionnées | `test-motor-v2.js`, `test-d-session-logic.js` |
| POSE-06 | Nouvelle base de mouvement lors d’une réacquisition Fun ; retour neutre et types stabilisés pour les bonus | `test-motion-mode-integration.js`, `test-fun-fps-e2e.py` |
| POSE-07 | Fondu audio déclenché par le dernier mouvement réel, puis reprise du gain | `test-motion-mode-integration.js` |
| SW-01 | Modules et chemins WASM requis dans l’installation critique ; préparation vérifiée dans les caches | `test-b-sw.js`, `test-audit-offline-status.js`, `test-offline-first-launch.py` |
| SW-02 | Cache du modèle Précis distinct du shell, avec portée et empreinte de contenu | `test-b-sw.js` : migration, empreinte, scope et éviction |
| DATA-01 | Réconciliation localStorage/IndexedDB et journal durable des suppressions | `test-e-storage.js` : écritures partielles et redémarrage |
| DATA-02 | Annulation d’import réellement sans effet ; fusion et restauration explicites | `test-audit-import-dialog.js`, `test-audit-browser.py` |
| DATA-03 | Restauration validée du profil et des préférences ; calibration étrangère non réutilisée | `test-e-import.js`, `test-e-storage.js` |
| DATA-04 | Purges déclarant leurs échecs et couvrant les données visées | `test-e-storage.js` : erreurs de suppression |
| DATA-05 | Sauvegarde et éviction de replay dans une transaction cohérente | `test-e-storage.js` : transaction annulée et rétention |
| DATA-06 | Durée cumulative indépendante des 200 sessions consultables ; portée des effacements explicite | `test-e-storage.js` : rétention, restauration et durée active |
| UX-00 | Écrans inactifs cachés, inertes et exclus de l’arbre d’accessibilité | `test-ux-controls.js`, `test-audit-browser.py` |
| UX-01 | Défis VS avec règles transportées, validées et verrouillées ; unités et versions comparables | `test-ux-vs.js` |
| UX-02 | Records et accueil actualisés après mutation des données | `test-ux-config-home.js` |
| UX-03 | Retour haptique centralisé et conforme à la préférence | `test-ux-haptics-static.js`, `test-audit-browser.py` |
| UX-04 | Recalibrage depuis Réglages préparant d’abord la configuration | `test-ux-config-home.js`, `test-audit-browser.py` |
| UX-05 | Défi du jour rafraîchi aux changements de données et de date à Tahiti | Tests d’accueil et de calendrier |
| UX-06 | Graphiques par métrique compatible, sans mélange points/tours/cadence ; résumé et tableau accessibles | `test-ux-stats.js`, `test-audit-browser.py` |
| UX-07 | Paysage tactile utilisable ; conseil caméra non bloquant ; manifeste sans verrou portrait global | Tests de styles et `test-audit-browser.py` |
| QA-01 | CI sur toutes les branches, pull requests et lancement manuel | `.github/workflows/test.yml` |
| QA-02 | Runner navigateur autonome, racine et sous-chemin ; aucun SKIP assimilé à PASS | `test-a-run-py.js`, `test-browser-support.py`, jobs navigateur |
| QA-03 | README, contribution, état courant et archives séparés ; provenance des tiers documentée | Relecture des sources et des liens relatifs |
| QA-04 | Version unique dans `package.json` ; favicon inclus dans l’empreinte de build | `test-a-build-hash.js`, `test-version.py` |
| QA-05 | Suspension commune des trois modes, poses partagées et calcul commun du temps de session | Tests de chevauchement caméra/visibilité/confirmation |

Les contrôles ajoutés couvrent aussi les radios au clavier, la restauration du
focus, les règles VS falsifiées ou anciennes et la distinction entre tentative
complète et tentative arrêtée trop tôt. Un retour navigateur ordinaire peut
quitter l’application ; la garde propre au mode installé reste distincte.
Le fantôme de record utilise uniquement des cumuls de tours compatibles et garde
la bonne cadence même pour un faible record (`test-ghost-metrics.js`).

## Changements de données et de mesure

### Les anciens scores restent consultables

Challenge, Rythmé et Fun produisent désormais des mesures de version **2**, en
conservant chacun leur unité. Une session ancienne sans champ de version reste en
version 1 : ses valeurs ne sont pas recalculées et elle n’est pas comparée à un
record v2. La durée, le tempo, le profil, l’unité et la version délimitent les
comparaisons. Les liens VS portent ces règles ; un lien incompatible est expliqué
et ne peut pas imposer une comparaison trompeuse.

Fun stabilise les types de mouvements avant de leur attribuer des bonus : une
brève vitesse nulle en haut d’un mouvement ne doit pas créer artificiellement un
autre type et un riff. Les points nécessitent toujours un mouvement réel frais.
Cette correction peut changer les bonus historiques et justifie la séparation
des scores Fun v1/v2, même si les valeurs du barème et les boosts restent les mêmes.

Une calibration antérieure à la version de signal 2 demande une nouvelle mesure.
La restauration d’un backup ne rend pas automatiquement valide une calibration
faite sur un autre appareil. Ces changements peuvent donc présenter un nouveau
record personnel à construire, tout en conservant les sessions historiques.

### Une tentative écourtée garde sa vraie durée

Chaque nouvelle session distingue la durée choisie (`duration`), le temps actif
effectué (`elapsedDuration`) et l’achèvement (`completed`). Les interruptions
caméra, arrière-plan et confirmation se superposent sans doubler le temps de
pause. Les mesures s’arrêtent à la fin de la fenêtre configurée.

Une nouvelle tentative incomplète reste visible dans l’historique et contribue au
temps réellement pratiqué. Elle ne crée pas de record, ne valide pas le défi du
jour et ne sert pas de défi VS ou de résultat de comparaison. Les anciens objets
sans indicateur d’achèvement conservent leur interprétation historique.

### Historique borné et progression cumulative

Les 200 dernières sessions et les cinq replays constituent la fenêtre de
consultation. Les totaux cumulatifs ont leur propre suivi. Quand un ancien profil
a déjà évincé des sessions sans mémoriser leur durée, cette durée passée n’est pas
reconstructible : le temps affiché est alors signalé comme un **minimum connu**.
La fusion de sauvegardes anciennes ne prétend pas reconstituer l’union exacte de
détails disparus.

Les marqueurs de suppression empêchent une copie IndexedDB plus ancienne de
réintroduire des données effacées. Les métadonnées internes de réconciliation ne
sont pas acceptées comme instructions depuis un fichier d’import. L’échec d’un
support de stockage est distingué de la réussite de l’autre dans les messages.
L’export JSON contient la progression prévue par le format, pas les vidéos.
Le format d’export est en version 3 et accepte les imports 1, 2 et 3. La base
IndexedDB passe à la version 3 avec un store `state` pour le journal et la
progression durable. Il n’est pas nécessaire de réinstaller ou d’effacer son
profil pour appliquer cette migration.

## Vérifications automatisées

### Exécution du 3 décembre 2026

Code vérifié : [`d0b7f8a`](https://github.com/VaiariiTepa/ori-challenge/commit/d0b7f8ae544b4f6746abdcf15ba9dddaa1018bf7),
arbre Git `47ee81f6f68ff6c796e33b4b942f0a91c86144ef`, identique au snapshot
local `9da1e5f` des scénarios navigateur. Le build applicatif est
`ori-challenge-ve56e53564c`. Environnement de validation : Node.js **20.20.2**,
Python **3.12.16**, Playwright **1.62.0**, Chrome for Testing headless **158.0.8127.107**
sous Linux. Le navigateur est fourni explicitement via `ORI_CHROMIUM_EXECUTABLE` ;
aucun cache Playwright n’a été renommé pour simuler une installation.
La dépendance de développement est alignée sur la version Playwright exécutée.
Le job GitHub installera son Chromium associé ; cette exécution distante reste
à confirmer après déblocage du compte.

| Contrôle exécuté | Résultat |
|---|---|
| `npm run test:ci` sous Node 20 | Code de sortie 0 |
| Cohérence des fichiers générés | Réussie ; 64 ressources du shell, 7 CSS regroupées |
| Syntaxe JavaScript | 43 modules, aucune erreur |
| Tests Node | 56 suites, 1 502 assertions réussies, aucun échec |
| Scripts Python statiques | 4 réussis, aucun échec, aucun scénario sauté |
| Socle Chromium sous `/ori-challenge/` | 8 scénarios réussis, aucun échec, aucun scénario sauté |
| Suite Chromium complète à la racine | 23 scénarios réussis, aucun échec, aucun scénario sauté |
| Accessibilité dans Chromium | Contrôle tactile et axe A/AA réussis sur les 8 écrans du scénario ; noms accessibles et zoom vérifiés |
| Ressources après 10 cycles complets | Aucun RAF, VFC, timer de session, URL objet, track caméra ou source audio résiduel |
| Liens relatifs des 7 documents courants | Aucune cible manquante |

Les assertions navigateur portent sur le vrai DOM, les réglages effectifs, les
imports, les modales, les replays et le stockage du navigateur. Le test hors ligne
charge réellement les fichiers WASM et le modèle local après coupure réseau du
contexte Chromium. Les parcours de danse et certains tests de performance utilisent
une caméra et/ou des inférences contrôlées : ils ne mesurent pas la précision ou
la performance physique de MediaPipe sur un téléphone.

Le [lancement GitHub Actions de ce code](https://github.com/VaiariiTepa/ori-challenge/actions/runs/47275333033)
a été refusé par l’infrastructure avant toute étape de job : blocage du compte
signalé par GitHub. **Les résultats ci-dessus sont des exécutions locales**, pas
des jobs GitHub annoncés réussis. Après résolution du blocage de compte, relancer
les vérifications sur la PR ; aucune exigence de test n’a été désactivée pour
masquer ce blocage.

### Commandes et couverture

La commande `npm run test:ci` contrôle les sorties du build, la syntaxe des
modules, tous les tests Node découverts et les scripts Python statiques.
`npm test` ajoute la suite navigateur complète sur un serveur local temporaire ;
elle suppose que Playwright et Chromium ont été installés.

La CI exécute le socle Chromium à la racine et sous `/ori-challenge/`. La suite
étendue s’exécute sur une pull request ou un lancement manuel. Une erreur, un
scénario sauté ou un navigateur indisponible produit une validation incomplète,
pas une réussite. Consulter les résultats attachés au commit concerné dans
[GitHub Actions](https://github.com/VaiariiTepa/ori-challenge/actions).

Les tests moteur utilisent notamment une calibration à 1,5 Hz, puis une
accélération à amplitude constante. La matrice couvre 2–4 Hz à 15 analyses/s et
2–6 Hz à 24 analyses/s, des horaires irréguliers, le bruit, la dérive, une amplitude
insuffisante et l’arrêt. La fréquence vidéo et la fréquence réelle d’inférence
restent distinctes ; elles sont visibles dans le diagnostic caméra.

Le scénario navigateur Fun utilise une trajectoire de six secondes réellement
analysée à 15, 30 et 60 images/s, avec horloges de test cohérentes. Après correction,
ses scores sont 9 100 / 9 110 / 9 100, soit 0,11 % d’écart relatif pour le seuil de
1 % conservé par ce scénario. Ce résultat décrit cette trajectoire synthétique,
pas une garantie de précision pour tous les mouvements.

## Validation restant à réaliser sur le terrain

| Domaine | Preuve attendue avant de conclure |
|---|---|
| Comptage sur danse réelle | Corpus autorisé et annoté, différents pratiquants, allures, distances, vêtements et éclairages ; faux positifs et cycles manqués par condition |
| Compatibilité mobile | iPhone/Safari, Android courant et Android plus modeste : caméra, audio, interruptions, chauffe et autonomie |
| Installation et mise à jour | Installation complète, mode avion, acquisition interrompue, passage d’une ancienne version avec modèles lite/full |
| Accessibilité | VoiceOver/TalkBack, clavier, taille de texte, paysage tactile et réduction des animations |
| Hébergement publié | HTTPS, CSP et autres en-têtes effectivement servis, types MIME, sous-chemin et trafic réseau |
| Contenu et diffusion | Validation pédagogique/culturelle des termes et démonstrations ; choix de la licence applicative et du domaine de production |

Ces validations ne sont pas remplacées par une caméra synthétique. En particulier,
la nouvelle matrice ne garantit pas le comptage à 5–6 Hz lorsqu’un appareil ne
fournit que 15 analyses/s. Le produit doit présenter une estimation de pratique,
pas une certification de performance artistique.

## Lot complémentaire — préparation de livraison et validation terrain

La v0.4.0 applicative n'est pas modifiée dans ce lot. Outils ajoutés :
- [Préparation du paquet public](../tools/package_release.py), à partir du SHELL
  du build et d'une liste restrictive ; SHA Git, empreintes SHA-256 et provenance.
- [Protocole terrain](FIELD-VALIDATION.md) : matrice initiale proposée de 48 essais,
  sans collecte de vidéo obligatoire, et [analyse locale des comptages](../tools/field_evaluate.py).
- [Checklist de livraison](RELEASE-CHECKLIST.md) : contrôles HTTPS, données et migration.

Le test statique [test-release-field-tools.py](../tests/test-release-field-tools.py)
a exécuté 8 cas sur des fixtures temporaires sous Python 3.13.5 (Linux), sans
échec ni cas ignoré. Le checkout complet et les binaires du dépôt n'ont pas
pu être récupérés dans cet environnement (résolution réseau indisponible) ;
la suite intégrale Node/Chromium et la préparation d'un vrai paquet n'ont pas
été réexécutées pour ce lot. Les résultats historiques restent rattachés à
leur commit de preuve. Le nouveau test est découvert par le runner statique.

Le lancement GitHub Actions [47276100594](https://github.com/VaiariiTepa/ori-challenge/actions/runs/47276100594)
reste en échec ; les étapes des jobs ne sont pas disponibles. Ne pas attribuer
un PASS distant ni annoncer la fusion ou le déploiement. Les essais physiques,
la validation culturelle et les contrôles sur l'hébergement cible restent
à réaliser.

## Lot complémentaire — vérification du paquet et compatibilité

Aucun changement du runtime v0.4.0. Le paquet préparé dispose maintenant
d'une vérification indépendante (liste exacte de fichiers, empreintes,
métadonnées, provenance et refus de fichiers supplémentaires/liés).
[verify_release.py](../tools/verify_release.py) contrôle l'intégrité par rapport
au manifeste de confiance, pas une signature cryptographique.

[check_browser_compat.py](../tools/check_browser_compat.py) prépare une
matrice de six scénarios de navigation : Chromium, Firefox, WebKit à la
racine et sous /ori-challenge/. Chaque scénario utilise uniquement public/
du paquet vérifié. Les transitions doivent être terminées, les écrans
inactifs masqués et inertes, et les erreurs JS non gérées absentes.
Un moteur indisponible ou un échec ne produit pas de validation verte.

[test-release-verification.py](../tests/test-release-verification.py) :
15 tests de fixtures exécutés sous Python 3.13.5 (Linux), aucun échec et
aucun ignoré. Les tests portent sur l'intégrité, la détection d'anomalies et
l'orchestration simulée des scénarios, pas sur un moteur navigateur réel.
Le listing de la matrice a aussi été exécuté. Le clonage complet échoue
toujours dans l'environnement d'exécution (résolution github.com).
Les six scénarios réels, le paquet réel et la suite intégrale restent à
exécuter sur un checkout accessible. La matrice reste manuelle pour éviter
d'augmenter sans validation le coût de la CI.

La [revue pédagogique](CALIBRATION-PEDAGOGY.md) contient les textes proposés
et les consignes précises d'intégration. Le guide actuel existe bien dans
camera-controller.js ; ses quatre étapes sont créées au runtime. Le besoin
concerne le contenu (immobilité avant le mouvement, cible de 5 cycles,
minimum conditionnel de 3, et messages cohérents). L'intégration applicative
et la validation culturelle restent ouvertes.

Dernier push contrôlé avant ce lot :
[47277659071](https://github.com/VaiariiTepa/ori-challenge/actions/runs/47277659071)
terminé en échec. Aucun nouveau PASS distant revendiqué.

## Relais de reprise locale — 9 décembre 2026

Dernier snapshot technique contrôlé : f420fa38c65904d13dec0b9b1bf055dbc1d8d3b5
(5 commits et 140 fichiers dans la PR #1 avant ce relais). PR ouverte, non
fusionnée. Run [48415054811](https://github.com/VaiariiTepa/ori-challenge/actions/runs/48415054811)
en échec : les jobs test et navigateur racine/sous-chemin sont en échec,
les étapes détaillées ne sont pas disponibles via le connecteur, et le job
étendu est ignoré sur push. Le blocage de compte antérieur est documenté ;
rechercher la cause réelle du run actuel avant de la réattribuer.

Le relais ajoute [AGENTS.md](../AGENTS.md), [la mémoire projet canonique](PROJECT-MEMORY.md)
et [la consigne de reprise ultra détaillée](LOCAL-AGENT-HANDOFF.md).
La [roadmap](ROADMAP.md), le [plan de tests](TEST-PLAN.md), README,
CONTRIBUTING et les références d'archive de progress.md sont actualisés.
L'ancienne référence WorkBuddy non présente dans l'arbre Git est remplacée.
La procédure de version obsolète (settings.js et fallback HTML manuel) est
corrigée : package.json, templates, build automatique.

Périmètre de ce commit : documentation seulement ; aucun fichier applicatif,
artefact généré, script de test ou outil runtime modifié. Aucun nouveau test
applicatif exécuté. Les résultats historiques ci-dessus restent attachés
aux snapshots indiqués. Priorité pour le clone local : L5 baseline, L6
intégration pédagogique réelle, L7 paquet vérifié et six scénarios navigateur,
puis L8 diagnostic exportable, L9 concurrence et L10 profilage selon preuves.
Les essais physiques, les droits de diffusion, le choix de licence/domaine,
la fusion et la production restent ouverts.
