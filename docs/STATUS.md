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

## Reprise locale — L5 baseline, L6 pédagogie, L7 paquet et matrice

Reprise exécutée le 9 décembre 2026 sur un clone Windows existant, branche
`fix/fiabilisation-audit-2026-12`. SHA de départ : `eaa37e7c98fa354583b634c0e9839745f6540bcd`
(= `origin/fix/fiabilisation-audit-2026-12` et tête de la PR #1, confirmée
ouverte via l'API GitHub). Environnement : Windows, Node **v24.12.0**
(`engines >= 20` ; l'exécution historique de référence reste Node 20),
npm 11.6.2, Python **3.12.10**, Git 2.56.1. Playwright Python d'abord en
1.60.0, puis aligné sur l'épingle `requirements-dev.txt` **1.62.0** avec
Chromium, Firefox et WebKit installés par la procédure officielle.

### L5 — Baseline réelle (sur `eaa37e7`, avant toute modification)

| Contrôle | Résultat |
|---|---|
| `npm run build:check` | Exit 0 — cache `ori-challenge-ve56e53564c`, 64 assets shell, 7 CSS |
| `npm run lint:modules` | Exit 0 — 43 modules |
| `npm run test:mediapipe` | PASS — empreintes 1.0.1 conformes, binaires réels |
| `npm run test:unit` | Exit 0 — 56 suites, 1 502 assertions |
| `npm run test:py:static` / `test:ci` | Exit 1 — 5 OK, **1 SKIP** : cas symlink de `test-release-verification.py` impossible sous Windows non élevé |
| Chromium socle `/ori-challenge/` | 8 PASS, 0 FAIL, 0 SKIP |
| Chromium complet racine | 23 PASS, 0 FAIL, 0 SKIP |

Le SKIP est une validation incomplète d'environnement, pas un échec du
produit. Aucune anomalie P1 nouvelle : la baseline reproduit les comptes
historiques du snapshot `d0b7f8a`.

### L6 — Pédagogie de calibration intégrée (commit `1f0d097`)

Guide en quatre repères (installer, cadrer, attendre immobile, viser la
cible) et note « ne juge pas ta danse » rendus depuis
[cal-constants.js](../modules/cal-constants.js) ; les nombres dérivent de
`TARGET_CYCLES`/`MIN_CYCLES`, aucun seuil ni version de mesure modifié.
Messages d'état harmonisés dans Challenge, Fun et Rythmé via `CAL_STATUS` :
plus d'invitation à bouger avant le signal, cadrage/lumière actionnables,
mains levées conditionnées à une calibration valide (Fun sans raccourci),
pas de réécriture `aria-live` quand le message est identique. Onboarding
aligné ; l'accès « Revoir le tutoriel » existait déjà dans Réglages.
Nouveau [test-calibration-pedagogy.js](../tests/test-calibration-pedagogy.js)
(31 assertions) ; attentes navigateur mises à jour sans affaiblissement.
Preuves sur ce commit : build `ori-challenge-v4120051dc7`, 57 suites /
1 533 assertions, Chromium 8/8 et 23/23. Revue visuelle réelle à 390 et
320 px (caméra simulée) : guide et note lisibles, contrôles accessibles.
La relecture culturelle par un enseignant reste **ouverte**.

### L7 — Paquet réel, vérification et matrice six scénarios

- `test-release-field-tools.py` harmonisé sur le contrat de sortie 77
  (commit `08ee567`) ; nouveau `test-release-exit-codes.js`. Sur ce poste
  Windows, `test:py:static` signale désormais honnêtement **2 SKIP** et
  `test:ci` sort à 1 ; sur un hôte avec symlinks, les deux suites passent.
- Première matrice sur le paquet de `08ee567` : **5 PASS, 1 FAIL** —
  WebKit sous `/ori-challenge/` : la bannière de mise à jour PWA
  s'affichait dès la première installation (état « installed » signalé
  après la prise de contrôle) et bloquait la navigation basse, sans aucun
  worker en attente. Corrigé dans `pwa.js` (commit `edfe02f`,
  garde `hadController`, régression unitaire ajoutée).
- Paquet final `candidate-edfe02ff25a3` depuis
  `edfe02ff25a341515416b4a8312f0dba984f0162` : **66 fichiers publics,
  ≈ 38 Mo**, `verify_release.py --expected-commit` OK, aucun fichier
  privé. Matrice : **6 PASS, 0 FAIL** (Chromium/Firefox/WebKit × racine
  et sous-chemin). WebKit headless ne prouve pas Safari/iOS réel.
- Sur le HEAD final : 58 suites / 1 537 assertions, Chromium 8/8 et
  23/23 (Playwright 1.62.0). Un premier passage complet a donné 22/23 :
  `test-worker-cap.py` à 0 rejet sous charge (assertion sensible au
  timing), repassé seul à 11/11 puis 23/23 au passage suivant — classé
  instable d'environnement, sans seuil modifié.

Après push de `cdec87e`, le run GitHub Actions
[48428918868](https://github.com/VaiariiTepa/ori-challenge/actions/runs/48428918868)
a échoué en quelques secondes : les quatre jobs ont `steps: []` et aucun
runner attribué, comme le blocage de compte historiquement documenté.
Ce n'est pas un échec du code ; aucun PASS distant n'est revendiqué et
la facturation n'a pas été touchée. Lots suivants : L8 diagnostic
exportable, L9 concurrence multi-onglets, L10 profilage.

## Refonte Ahi Flow — 9 décembre 2026 (AHF-0 à AHF-3, partielle)

Environnement : Windows, Node 24.12.0, npm 11.6.2, Python 3.12.10,
Playwright 1.62.0. Base de référence : `81e2f26` (worktree séparé pour la
baseline). Aucune modification de moteur, de mesure, de stockage ou de format
d'export.

| Contrôle | Résultat |
|---|---|
| `npm run build` / `build:check` | Exit 0 — 8 CSS bundlés |
| `npm run lint:modules` | Exit 0 — 43 modules |
| `npm run test:unit` | Exit 0 — 58 suites, 1 537 assertions, 0 échec |
| `python tests/audit-css.py` | Exit 0 — 313 classes, 33 keyframes, 0 morte, 0 non définie |
| `python tests/audit-a11y.py` (statique) | 6/6 OK, dont A5b étendu aux 5 palettes |
| `python tests/_run_browser_ci.py` (socle) | 8 PASS, 0 FAIL, 0 SKIP |
| `npm run test:py:static` | 2 SKIP connus (cas symlink Windows non élevé) |

Preuves : baseline `output/ahi-flow/before/` (hors Git, 8 profils, 0 erreur) et
captures après dans `output/ahi-flow/after/`. Outil de captures versionné :
`tools/capture_ahi_flow.py` (données et caméra synthétiques).

Limites : la revue Impeccable n'était pas terminée ; les transitions
(`transition: all`, blur animé, `width` animé) et la proportion chromatique de
l'accueil sont reportées ; aucune mesure de friction sur participants ni
validation sur appareil réel ; la CI distante reste à constater.

## Recette Ahi Flow — fiabilisation du banc de captures (9 décembre 2026)

Relecture distante au commit `34b7f7a` : l'ancien outil
`tools/capture_ahi_flow.py` terminait toujours à 0, ne remontait pas les
erreurs de clic de `Session` dans le rapport, ignorait les échecs des
seams de simulation et pouvait attribuer une capture à un autre écran.
La feuille de départ était recherchée dans Fun, alors que le parcours
Challenge l'ouvre (cf. `tests/test-modal-flows.py`). Aucun nouveau défaut
du moteur n'est démontré par ces constats sur le banc.

Corrections de l'outillage uniquement : rapport v2, profils demandés et SHA,
état de l'arbre, captures avant/après l'état observé, empreintes SHA-256,
vérification des fenêtres, progression du tutoriel, score positif,
sélection explicite des profils et retour non nul si recette incomplète.
Capture de la feuille de départ déplacée dans le parcours Challenge.
Les service workers sont bloqués **dans le banc synthétique seulement**
pour empêcher le cache de contourner les interceptions de modules ;
les tests PWA et hors ligne existants restent indépendants et obligatoires.
Le vérificateur autonome est `tools/verify_ahi_flow_capture.py`.

Les 18 tests de fixtures du vérificateur avaient été rapportés PASS lors
de la tentative précédente. Les deux blobs correspondants ont été
retrouvés et réutilisés sans modification ; leur intégration au producteur
de captures reste à exécuter sur le poste. Aucun nouveau lancement de la
suite navigateur, aucune reconstruction du paquet ou des artefacts ici.
Les PNG historiques et les rapports v1 restent des traces, non une
nouvelle validation v2. Les captures privées ne doivent pas être committées.

Prochaine exécution locale (checkout complet propre, build et ressources réelles) :

    npm run build:check
    python tests/test-ahi-flow-capture.py
    python tools/capture_ahi_flow.py --tag after-v2
    python tools/verify_ahi_flow_capture.py output/ahi-flow/after-v2/report.json --expected-commit <SHA_COMPLET> --require-clean

Pour une itération ciblée, fournir la même liste `--profiles` aux deux
commandes ; un sous-ensemble n'est pas la matrice complète. Le PASS
du vérificateur signifie couverture du plan synthétique, concordance des
états et intégrité des fichiers (en-tête PNG et empreinte, pas inspection
des pixels). Il ne certifie pas la présence d'un splash autonome, toutes
les variantes de fenêtres, la conformité WCAG, la qualité graphique,
la fiabilité de MediaPipe ni la friction humaine.

AHF-4 reste ouvert. Traiter D05 (transitions), D21 (corail) et D22
(iconographie SVG), compléter la matrice des 13 écrans et de leurs
variantes, les revues des Skills, puis refaire le paquet et les six
scénarios cross-browser. Aucune modification d'un fichier servi par la PWA.

## AHF-4 — correctif de finition préparé (D05/D21/D22)

Relecture au commit `4daa9e1` : le texte blanc sur le corail #EA603D donne
3,37:1 ; #171717 sur ce même fond donne 5,33:1. L'ancienne borne #D9522F
donne seulement 4,44:1 avec l'encre sombre. Ces ratios sont calculés selon
la luminance relative WCAG, sans prétendre valider le rendu composé.
Le nouveau script `tools/prepare_ahi_flow_finish.py` contient une première
passe de finition exécutable : fond corail uni et encre sombre sur les
sélections concernées, hero sobre avec action capsule, défi secondaire
neutre, arcs décoratifs, transitions ciblées, suppression des pulsations
décoratives permanentes, 12 occurrences d'icônes SVG inline (navigation,
réglages, caméra, packs, confidentialité). Les noms accessibles sont
conservés. Les pictogrammes dynamiques et autres emojis restent à auditer.

Le script est commité, **pas appliqué à l'application**. Il refuse des
sources dont les empreintes diffèrent de la baseline, prévisualise sans
écrire par défaut, exige un checkout propre pour appliquer, contrôle le
build initial, lance le vrai build puis build:check et restaure les cinq
fichiers concernés si une exception survient. Ne pas contourner le garde-fou
si l'agent local a modifié ces sources ; réconcilier les différences.

    python tools/prepare_ahi_flow_finish.py
    python tools/prepare_ahi_flow_finish.py --apply

Vérifications réellement effectuées : compilation Python 3.13.5, parsing XML
des 12 fragments SVG du dictionnaire, test de hash Git et des ancres uniques,
calcul des contrastes. Le blob publié correspond au script contrôlé.
L'application, la reconstruction et les navigateurs n'ont pas été exécutés :
le clone GitHub échoue dans cet environnement (DNS indisponible). Les cinq
Skills locaux n'ont pas été exécutés ici. D05/D21/D22 restent ouverts tant
que le correctif n'est pas appliqué, ajusté et validé. Après application,
relancer tests statiques/unitaires, audit-a11y, captures v2 sur les profils
Ahi clair/sombre et autres palettes, navigation/clavier, reduced motion,
forced colors, mesure de surface corail, puis matrice complète. Vérifier
les règles d'animation et les tests existants avant de modifier les délais.
Ne pas confondre une revue du code avec une recette sur appareil.

## AHF-4 finition, L9 et L8 — 11 décembre 2026 (Claude, banc cloud)

Commits sur `fix/fiabilisation-audit-2026-12`, depuis `f89728a` :
`d36e733` (Ahi Flow D05/D21/D22), `05d8ae0` (L9, correctif stockage),
`367bdba` (L8, diagnostic). Environnement : conteneur Linux, clone issu
d'un bundle du dépôt local, Node 22.23.5, Python 3.13.18, Playwright
1.62.0, Chrome for Testing 158.0.8127.88 headless
(`ORI_CHROMIUM_EXECUTABLE`). Firefox/WebKit de Playwright non
téléchargeables ici : la matrice cross-browser L7 n'a pas été rejouée.

**AHF-4.** `tools/prepare_ahi_flow_finish.py --apply` exécuté sur un arbre
propre (garde-fous d'empreintes respectés, build + build:check OK). En plus :
plus aucun `filter: blur` animé (D05) ; sprite SVG interne de 31 icônes au
trait originales et emoji retirés des boutons, titres, contrôles de
calibration, choix caméra et noms accessibles (D22) ; `audit-a11y.py` A4
contrôle désormais aussi les boutons qui contiennent des balises. Emoji de
contenu dynamique (packs, combos, coach, onboarding, couronne) conservés :
choix éditorial à confirmer. Les cinq Skills locaux n'ont **pas** été
exécutés (installés sur le poste du propriétaire, pas dans ce banc) : la
revue croisée finale AHF-4 reste à faire, tout comme la mesure de friction.

**L9.** Nouveau scénario `tests/test-multi-tab-storage.py` : deux pages du
même contexte, barrière BroadcastChannel, rechargement puis relecture LS +
IndexedDB. Défaut **reproduit** (3 tours sur 10, sous-chemin, sous charge) :
une session supprimée dans l'onglet B revenait si l'onglet A la marquait
« partagée » avec une copie en retard ; même défaut contre « vider
l'historique ». Régression déterministe `tests/test-multitab-delete-update.js`
en échec avant correctif (2 FAIL), verte après. Correctif : une modification
garde la révision de naissance (`_createdRevision`) ; journal et purge
comparent la naissance. Réenregistrement ou import postérieur restent
visibles. Champ exclu de l'export ; aucun changement de schéma IDB ni de
format d'export. Politique : un geste destructif l'emporte sur une
modification concurrente d'une version antérieure ; une suppression de
session conserve XP et pratique cumulées (contrat existant).
Non couvert : double ouverture/upgrade IDB, stockage plein, quota, mise à
jour du service worker avec deux onglets, Firefox/WebKit.

**L8.** Réglages › Application › Diagnostic technique : aperçu, copie,
fichier `.json` local ; schéma par liste blanche documenté dans
[DIAGNOSTIC.md](DIAGNOSTIC.md). Rien n'est envoyé ni stocké, aucun timer,
caméra jamais demandée.

Résultats sur `367bdba` :

| Commande | Résultat |
|---|---|
| `npm run test:ci` | 0 — build:check OK, 45 modules, 60 fichiers / 1 566 assertions, 7 scripts statiques |
| `python tests/_run_browser_ci.py --all` | 1 — 24 PASS / 1 FAIL : `test-worker-cap.py` (0 rejet du cap : la caméra factice livrait 20 i/s sous charge, sous la cible 24 Hz) ; vert seul (11/11) au passage précédent. Instable d'environnement, seuil non modifié |
| `python tests/_run_browser_ci.py --prefix /ori-challenge/` | 0 — 8/8 |
| `test-multi-tab-storage.py`, 10 tours, sous-chemin | 0 — 216/216 (avant correctif : 210/216) |
| `test-diagnostic-export.py` | 16/16 |
| `capture_ahi_flow.py --tag after` puis `verify_ahi_flow_capture.py --expected-commit 367bdba… --require-clean` | 0 — 10 profils, 140 captures, 0 erreur ; PASS du vérificateur (intégrité et états observés seulement) |

Relecture visuelle avant/après (Ahi sombre et clair, Hibiscus) : corail
limité à l'action principale, icônes cohérentes, aucun écran cassé. Un
défaut trouvé et corrigé ensuite : icône de lecture du replay trop petite
(commit suivant, recontrôlé sur le profil Ahi sombre, test:ci et 5 scénarios
navigateur verts). Captures non committées (output/ ignoré).

Prochaines actions : revue finale des cinq Skills et mesure de friction sur
le poste du propriétaire, paquet + matrice Firefox/WebKit, L9 restant
(upgrade IDB, quota, SW à deux onglets), L10, lecture des annotations CI
après push (accès GitHub requis).
