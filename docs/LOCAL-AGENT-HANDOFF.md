# Relais de mission — agent IA local

**Mission du propriétaire : reprendre et terminer les améliorations réalisables
par un agent IA, sans perdre les corrections déjà effectuées.** Ce document
est une consigne d'exécution, pas une demande de refaire une analyse générale.
Prendre des initiatives sur les correctifs documentés et les défauts reproduits,
mais ne pas publier un produit non validé. Date du relais : 9 décembre 2026.

## 0 — Contexte, sources et périmètre

Lire [AGENTS.md](../AGENTS.md), [PROJECT-MEMORY.md](PROJECT-MEMORY.md),
[ROADMAP.md](ROADMAP.md) et [STATUS.md](STATUS.md). L'audit de départ comptait
28 constats (9 P1, 18 P2, 1 P3). Ils sont tous décrits comme implémentés
dans STATUS ; vérifier leur non-régression, ne pas recréer le backlog ancien.
La version 0.4.0 est sur la PR [#1](https://github.com/VaiariiTepa/ori-challenge/pull/1).
La branche de travail n'est pas la branche de base de la PR. Dernier commit
technique connu : f420fa38c65904d13dec0b9b1bf055dbc1d8d3b5.
Ce relais ajoute exclusivement de la documentation. Le prochain agent doit
synchroniser la branche distante, pas checkout ce SHA en detached HEAD pour
développer. Les rapports antérieurs et docs/progress.md sont des archives.
L'agent distant a publié les outils de livraison et la spécification de
calibration mais n'a pas pu reconstruire le runtime, faute de clone complet.

Objectif : après une baseline réelle, livrer les lots L6–L10 avec preuves
si réalisables. L11 contient des essais matériels, des décisions humaines
et les contrôles de préproduction. Avancer sur des lots indépendants même
si une validation externe est bloquée, sans prétendre clore celle-ci.

## 1 — L5 P0 : reprendre le bon dépôt et établir la baseline

### 1.1 Clone et protection du travail existant

Sur Windows (PowerShell) ou Linux, choisir un dossier de travail libre,
hors webroot public. Dans le cas d'un clone neuf :

~~~sh
git clone --branch fix/fiabilisation-audit-2026-12 https://github.com/VaiariiTepa/ori-challenge.git ori-challenge
cd ori-challenge
git remote -v
git status --short --branch
git fetch origin --prune
git branch -vv
git log -8 --oneline --decorate
git rev-parse HEAD
git rev-parse origin/fix/fiabilisation-audit-2026-12
git ls-tree HEAD modules assets vendor
~~~

Si un clone existe : ne pas écraser, nettoyer, stash ou reset des modifications
appartenant à autrui. Inspecter status, diff, commits locaux et upstream.
Créer un worktree propre si nécessaire, depuis la branche distante vérifiée.
Si le dépôt de travail a déjà avancé, lire les commits depuis le relais ;
adapter les tâches au lieu d'annuler leur travail. Vérifier l'état de la PR
dans GitHub (ou gh pr view 1 si gh est installé et authentifié). Si elle
est fusionnée/fermée ou si la cible a changé, ne pas la rouvrir aveuglément :
déterminer la branche correcte et signaler la situation.

En checkout propre de la branche : git pull --ff-only. Une divergence est
un blocage à résoudre consciemment, pas un motif de force-push. En cas de
travail parallèle, réserver un worktree par lot ; l'intégrateur seul met
à jour la branche de PR. Ne pas exposer de secrets ni afficher les tokens.

### 1.2 Outillage, ressources et environnement

Node 20 (ou compatible selon package.json ; reproduire Node 20 d'abord),
Python 3.12 recommandé, Git, navigateur Playwright. Vérifier :

~~~sh
node --version
npm --version
python --version
git --version
git status --short
~~~

Aucun npm install nécessaire pour le runtime. Installer les dépendances Python
de test dans un environnement isolé **hors dépôt** si possible (le .gitignore
n'exclut pas nécessairement .venv). Exemple Windows :

~~~powershell
python -m venv "$env:USERPROFILE\ori-test-venv"
& "$env:USERPROFILE\ori-test-venv\Scripts\python.exe" -m pip install -r requirements-dev.txt
~~~

Activer cet environnement si autorisé, ou utiliser son python.exe explicitement
pour les commandes Python. Attention : les scripts npm appellent python depuis
PATH ; vérifier que la commande résout le même environnement. Ne pas changer
la politique de sécurité du système uniquement pour activer un venv. Sous Linux,
utiliser par exemple un venv dans le dossier personnel. Ne pas modifier la
version de Playwright pour contourner un téléchargement indisponible. Installer
le navigateur via la procédure officielle ; sous Linux les dépendances système
peuvent nécessiter l'accord du propriétaire.

~~~sh
python -m pip show playwright
python -m playwright install chromium
python -m playwright install firefox webkit
~~~

Si Chromium ne peut pas être installé mais un binaire de confiance est présent,
la suite Chromium accepte ORI_CHROMIUM_EXECUTABLE (voir tests/_browser_support.py).
Exemple PowerShell, adapter le vrai chemin :

~~~powershell
$env:ORI_CHROMIUM_EXECUTABLE = "C:\chemin\chrome.exe"
~~~

Le runner multi-navigateurs manuel utilise ses moteurs Playwright installés ;
ne pas lui fournir un Chromium en le présentant comme Firefox ou WebKit.
Aucune copie renommée d'un cache de navigateur pour simuler une installation.
Ne pas committer les binaires de navigateur ni les environnements virtuels.

Vérifier vendor/mediapipe/1.0.1 : vision_bundle.mjs, lite/full .task, les
deux chemins JS/WASM simd et nosimd. Vérifier que ce sont les binaires réels,
pas des pointeurs ou fichiers vides. Lire vendor/README.md et
docs/MEDIAPIPE-VALIDATION.md. Exécuter npm run test:mediapipe. Un problème
de ressources doit être résolu par le dépôt/provenance, jamais par un modèle
factice ou téléchargé au hasard.

### 1.3 Baseline : d'abord vérifier, ensuite reconstruire

Sur l'état fraîchement cloné, **avant** npm run build, lancer :

~~~sh
npm run build:check
npm run lint:modules
npm run test:unit
npm run test:py:static
npm run test:mediapipe
python tests/_run_browser_ci.py --list
python tests/_run_browser_ci.py --prefix /ori-challenge/
python tests/_run_browser_ci.py --all
git status --short
~~~

La commande npm run test:ci regroupe build/check, lint, unitaires et statiques ;
exécuter aussi cette commande de référence. Les runners ouvrent un serveur
temporaire loopback : pas besoin de XAMPP pour la suite. Pour exécuter un seul
script navigateur en dehors du runner, démarrer explicitement un serveur local
et définir ORI_BASE vers son URL réelle ; ne pas confondre avec localhost par
défaut. Le serveur loopback de test n'est pas un hébergement de production.

Conserver les logs dans output/baseline/ (ignoré), pas dans les sources.
Consigner commandes, exit codes et versions. Exemple PowerShell :

~~~powershell
New-Item -ItemType Directory -Force output/baseline | Out-Null
npm run test:ci 2>&1 | Tee-Object output/baseline/test-ci.log
$code = $LASTEXITCODE
"exit=$code" | Set-Content output/baseline/test-ci.exit.txt
if ($code -ne 0) { Write-Warning "Baseline en echec : voir le log." }
~~~

Appliquer la même logique à chaque commande ; ne pas interpréter l'exit code
de Tee-Object comme celui du test. Sous bash, utiliser set -o pipefail et tee
ou redirection puis récupérer le code du processus. Un timeout, code 77,
moteur absent ou scénario ignoré = validation incomplète. Distinguer échec
de l'environnement, régression du produit et test obsolète. Ne pas baisser
un seuil, désactiver un test, changer une assertion uniquement pour obtenir
du vert. Garder l'état de départ des fichiers générés ; si build:check échoue
sur checkout propre, documenter la divergence et reproduire avant régénération.
Ne pas éditer sw.js/index.html/app.css à la main.

Comparaison historique : 56 suites Node/1502 assertions, 43 modules,
4 scripts Python statiques au snapshot d0b7f8a ; 23 scénarios Chromium racine
et 8 sous-chemin. Les deux lots suivants ajoutent 2 scripts statiques et
23 cas unittest de fixtures. Les nombres effectifs peuvent différer :
relever le nouveau total, ne pas le prédire comme une preuve.

### 1.4 CI distante

Vérifier [Actions](https://github.com/VaiariiTepa/ori-challenge/actions) pour
le SHA actuel. Le run 48415054811 était en échec, sans détail d'étapes visible
via le connecteur ; browser-extended ignoré sur push (normal pour cette
condition). Le blocage historique signalait la facturation du compte.
Ne pas modifier le compte, l'abonnement, les limites, ni contourner les checks.
Informer le propriétaire si le problème reste présent. Relancer les jobs
uniquement si les autorisations et la situation le permettent. Continuer les
tests locaux indépendants. Aucun PASS GitHub distant sans résultat attesté.

**Sortie L5 :** commit de départ consigné, ressources vérifiées, baseline
réellement exécutée ou blocages précis, plan adapté aux régressions nouvelles.
Si anomalie P1 reproductible, la corriger et tester avant une extension UX.
Un échec navigateur n'interdit pas de travailler sur un lot indépendant,
mais interdit de déclarer validée la version complète.

## 2 — L6 P1 : intégrer réellement la pédagogie de calibration

C'est le prochain changement prioritaire visible par les utilisateurs.
La spécification [CALIBRATION-PEDAGOGY.md](CALIBRATION-PEDAGOGY.md) contient
les quatre étapes et les messages prêts à intégrer. Ne pas la réécrire
comme seul livrable : implémenter l'interface et les tests.

### 2.1 État de départ constaté

- modules/camera-controller.js : CALIBRATION_STEPS et renderCalibrationGuide()
  remplissent dynamiquement #cal-guide-list après l'introduction caméra.
  Le ol vide de index.template.html n'est pas un défaut en soi. Ne pas ajouter
  une deuxième liste ou supposer que l'écran est vide au runtime.
- modules/onboarding.js : trois écrans, dont un texte initial de 3 fa'arapu ;
  il mentionne déjà que le compteur n'évalue pas la danse.
- modules/challenge.js, fun.js, rythme.js : status différents, parfois « fais
  3 » avant le signal de départ, guidage de cadrage répété. Challenge possède
  une hystérésis de messages ; Fun et Rythmé doivent être examinés pour les
  répétitions DOM/aria-live. Ne pas modifier le cycle d'état pour un libellé.
- modules/cal-constants.js : TARGET_CYCLES=5, MIN_CYCLES=3,
  EARLY_FINALIZE_MS=9000, STILL_MS=600, VALID_MS=400 (état du snapshot).
  Lire la condition réelle de finalisation, les retries et la fenêtre de
  stabilité. Ne pas promettre une réussite après trois tours.
- modules/settings.js importe déjà showOnboarding ; vérifier si un accès au
  tutoriel existe réellement dans Réglages avant d'en ajouter un autre.

### 2.2 Réalisation

1. Faire l'inventaire des textes dans index.template.html, camera-controller,
   onboarding et les trois modes, y compris retry, bascule caméra et départ
   mains libres. Relever tests qui matchent les anciens textes.
2. Remplacer les repères redondants : installer, cadrer/éclairer, attendre
   immobile, viser cinq cycles naturels jusqu'à réussite automatique. Expliquer
   que trois cycles peuvent suffire si les conditions réelles le permettent.
   Dériver les nombres des constantes existantes si cela évite une divergence.
3. Aligner le premier message après chargement : attendre le signal de début,
   plutôt qu'une invitation immédiate au mouvement. Les consignes de pose,
   angle, taille, lumière et immobilité doivent mener à une action concrète.
   Si la pose est absente, ne pas diagnostiquer à tort un mauvais geste.
4. Conserver la priorité des messages d'erreur/pause, l'hystérésis et
   l'accessibilité. Examiner les mises à jour répétées de textContent : n'écrire
   que si contenu ou état change lorsque c'est pertinent. Ne pas masquer un
   défaut prolongé par un debounce trop long. Maintenir les retries explicites
   et temporisés ; ne pas prolonger arbitrairement la calibration.
5. Mains levées uniquement quand le mode le prévoit (Challenge/Rythmé) et la
   calibration est réellement valide. Fun n'affiche pas un raccourci absent.
   Aucun changement de seuil du moteur, de métrique, de caméra ou de permission.
6. Assurer un accès clair à la révision du tutoriel si le parcours existant
   n'en offre pas un. Proposer la familiarisation sans score comme évolution
   séparée si elle exige une nouvelle logique de session ; ne pas ajouter un
   faux mode pédagogique non testé. Le tutoriel est un accompagnement caméra,
   pas un cours de technique. Toute démonstration de danse doit être relue et
   autorisée par un enseignant de 'ori.
7. Inspecter le style existant .cal-guide, les écrans à 320/390 px, le clavier,
   zoom texte 200 %, le contraste de status, le paysage et prefers-reduced-motion.
   La vidéo, le compteur de progression et les contrôles Retour/Réessayer
   doivent rester visibles et accessibles. Ne pas agrandir simplement un bloc
   qui rendrait les boutons inaccessibles.

### 2.3 Tests à ajouter et maintenir

Test unitaire de messages communs si factorisés ; vérifier cible/minimum et
les branches des états sans modifier la logique de CAL. Test DOM/navigateur
du guide rendu exactement une fois, quatre repères présents, ordre et
contenu, réentrée, annulation introduction, retry et changement de mode.
Tester les trois modes, avec caméra contrôlée et permissions traitées par le
vrai parcours. Ne pas bypasser l'intro ou les guards pour faire passer un test.
Utiliser les helpers et fixtures existants. Tester la stabilité de texte
avant/après changement de check, et les annonces inutiles. Tester progression
3/5 encore en cours puis finalisation selon condition existante. Tester les
mains levées avec calibration invalide et valide ; aucun départ prématuré.

Tests ciblés existants à lire :
tests/test-c-calibration.js, tests/test-calibration.js, tests/test-counter-synth.js,
tests/test-motor-v2.js, tests/test-c-session-loops.js, tests/test-motion-mode-integration.js,
tests/test-camera-cancel.js, tests/test-camera-resilience.py,
tests/test-camera-portrait.py, tests/test-audit-browser.py, tests/test-ux-visual.py,
tests/audit-a11y.py, tests/test-back-full.py. Vérifier les directives de runner.

Après modifications : npm run build ; npm run test:ci ; tests Chromium
racine et sous-chemin ; comparer git diff des artefacts. Le hash change
avec les sources et le template ; pas de bump de métrique pour du texte.
Faire une revue visuelle réelle du navigateur. Noter la validation culturelle
comme ouverte. **Sortie L6 :** code effectif, nouveaux tests, artefacts cohérents,
messages et parcours vérifiés, pas de promesse de précision réelle.

## 3 — L7 P1 : valider le vrai paquet et la compatibilité multi-navigateurs

Les outils existent, ne pas les recréer :
tools/package_release.py, tools/verify_release.py,
tools/check_browser_compat.py, tests/test-release-field-tools.py,
tests/test-release-verification.py. Lire [RELEASE-CHECKLIST.md](RELEASE-CHECKLIST.md).

1. Exécuter les deux tests Python ciblés sur le checkout réel. Vérifier les
   cases skip : test-release-verification.py renvoie 77 si unittest a ignoré
   un cas ; test-release-field-tools.py utilise unittest.main() au snapshot.
   Reproduire le cas de symlink indisponible ou simuler le résultat unittest :
   ne pas comptabiliser un skip comme PASS au niveau du runner. Si confirmé,
   harmoniser le code de sortie de ce script avec le contrat 77 et ajouter
   un test de l'orchestration. Ne pas supprimer la protection symlink.
2. Vérifier la liste SHELL réelle et les 66 fichiers prévus au snapshot, y
   compris full hors précache, WASM et icônes ; une nouvelle ressource doit
   avoir une règle restrictive et un test. Vérifier les notices, licences et
   provenance, notamment fonts et modèles ; les registres existants ne
   suffisent pas à prouver les droits de distribution. Ne pas télécharger une
   licence ou modifier le code de licence sans vérifier la correspondance.
3. Sur un commit propre après corrections et build, générer un paquet avec
   un nom inédit (pas d'écrasement). Exemple PowerShell :

~~~powershell
$sha = (git rev-parse HEAD).Trim()
$name = "candidate-" + $sha.Substring(0,12)
python tools/package_release.py --name $name
if ($LASTEXITCODE -ne 0) { throw "Packaging failed" }
python tools/verify_release.py "output/$name" --expected-commit $sha
if ($LASTEXITCODE -ne 0) { throw "Verification failed" }
python tools/check_browser_compat.py "output/$name" --expected-commit $sha
~~~

Le script package_release.py refuse une copie avec changements visibles par
Git. Ne pas contourner ce contrôle. Après tests, committer le lot, vérifier
le checkout propre puis empaqueter. Si un nouveau commit est créé, nom et
SHA doivent correspondre ; conserver la trace des artefacts, pas leurs données
dans Git. Sous bash, utiliser sha=$(git rev-parse HEAD) et un nom distinct.

4. Vérifier réellement le paquet : comparer nombre/volume de fichiers, absence
   de docs/, tests/, tools/, .git, .env et données privées, SHA256SUMS et
   RELEASE.json, provenance. Le vérificateur contrôle l'intégrité relativement
   au manifeste conservé de confiance ; ce n'est pas une signature et ne
   valide pas les licences ni le contenu de toutes les ressources.
5. Lancer les six scénarios (Chromium/Firefox/WebKit x racine/sous-chemin) sur
   public/ uniquement. Le runner utilise Playwright réel et attend les
   transitions ; les 15 tests de fixtures précédents n'ont pas exécuté ces
   navigateurs. Corriger les incompatibilités reproduites (surtout inert,
   focus, modales, navigation, reduced motion) puis retester. Distinguer un
   échec de lancement du moteur et un échec applicatif. Étendre par étapes :
   settings, données, offline si pris en charge, import/export, sans faire
   dépendre un simple smoke de la disponibilité d'une caméra.
6. Après première exécution locale concluante, envisager une matrice CI
   manuelle dédiée (workflow_dispatch, lecture seule, budgets explicites,
   aucun secret). Pas de nouveaux jobs systématiques coûteux sans accord.
   Chromium existant reste obligatoire et ne doit pas être affaibli.

**Sortie L7 :** paquet réel vérifié, 6 résultats distincts, anomalies
reproduites/traitées, liste des limitations par moteur. Un WebKit headless
ne prouve pas Safari/iOS sur un téléphone réel.

## 4 — L8 P2 : diagnostic technique exportable, local et minimal

Le module modules/camera-debug.js fournit déjà debugSnapshot() et un overlay
?debug=camera, actualisé toutes les 400 ms. Il expose des dimensions, cadrage,
lumière, backend, durée d'inférence, fréquence mesurée/cible, âge de pose,
rejets et compteur. Examiner modules/video.js, pose-scheduler.js, modes.js,
settings.js, share.js et modal.js. Ne pas créer un deuxième moteur de diagnostic.

Proposition d'implémentation (à adapter après lecture réelle) :
- Ajouter une fonction pure qui construit un schéma diagnostic v1 **par liste
  blanche**, à partir d'un snapshot et de valeurs typées. Exemple de champs :
  schemaVersion, versionApp, état général de préparation, modèle demandé et
  réellement chargé (lite/full/inconnu), backend (worker/main/inconnu),
  dimensions vidéo bornées, catégorie d'orientation, fit, taille visible,
  fréquence vidéo et fréquence d'inférence distinctes, cible Hz, durées
  médiane/p95 si disponibles, état bridé, âge de pose borné, rejets techniques
  par cause, booléens de disponibilité caméra/cache. Toute donnée absente,
  invalide ou non finie devient null/inconnu, pas un succès inventé.
- N'exporter ni images, vidéo, audio, landmarks, historique, scores, nom,
  calibration brute, deviceId/groupId, numéro de série, UA complet, URL de
  page/query, stockage entier, logs bruts, IP, chemin local, token, date précise
  superflue ou référence de partage. Les champs libres sont exclus ; valeurs
  numériques raisonnablement bornées et éventuellement arrondies. Les
  dimensions et capacités restent des informations techniques potentiellement
  identifiantes par combinaison : parler de minimisation, pas d'anonymat absolu.
- Export explicite par action utilisateur, aperçu du contenu et explication
  « rien n'est envoyé ». Option copie et/ou téléchargement JSON local.
  Aucun upload, analytics, stockage durable par défaut, ni demande caméra
  juste pour exporter un diagnostic. Accessible sans overlay visuel si possible
  depuis Réglages/Aide ; ne pas afficher de données techniques dans le parcours
  normal sans demande. Éviter les timers supplémentaires.
- Reprendre les mécanismes de copie/téléchargement déjà présents, valider le
  MIME, libérer l'ObjectURL, gérer refus de clipboard et absence de caméra.
  Pour un export en cours de danse, s'assurer qu'il n'altère ni run, ni
  pause, ni audio ; sinon réserver l'action à l'écran non actif approprié.

Tests : fonction pure avec état absent, NaN/Infinity, types inattendus et
objets contenant des données privées sentinelles ; liste exacte de clés et
sous-clés ; pas de chaîne libre provenant du navigateur ; génération répétée
sans fuite URL/timer, pas de requête externe, refus permission caméra,
navigation et lecteur d'écran. Test navigateur de l'action réelle, JSON
parseable, inspection réseau avec données fictives. Documenter un exemple
strictement fictif. **Sortie L8 :** fonctionnalité utile, export maîtrisé,
preuve de minimisation et absence d'envoi. Aucun nouveau backend.

## 5 — L9 P1/P2 : robustesse multi-onglets et mutations concurrentes

Risque à explorer, pas un bug déjà confirmé. Lire storage.js : _historyQueue,
_storageGeneration, _pendingHistory, _revisionClock, migration, journal,
IndexedDB state, watchers et purge. Une queue JS interne peut ne sérialiser
que les opérations d'un onglet ; vérifier ce que font les transactions
IndexedDB et les notifications de storage. Examiner les conflits réels avant
de modifier la persistance. Ne pas refaire l'audit DATA-01 à 06 de zéro.

Créer un scénario Playwright avec deux pages du **même contexte/origine**,
même stockage et données fictives, et contrôles reproductibles. Ne pas utiliser
deux contextes isolés pour prétendre tester un partage de stockage. Coordonner
les opérations via Promise/barrières ou événements contrôlés, éviter les
sleeps aléatoires ; recharger les deux pages et contrôler les données durables.

Matrice minimale :
- A enregistre session A, B enregistre B, opérations croisées ; aucune session
  valide ne disparaît, total calculé selon contrat et pas d'XP dupliquée.
- Suppression A vs écriture B d'une copie ancienne ; tombstone respecté,
  session supprimée ne ressuscite pas au redémarrage.
- Purge complète vs écriture ou finalisation tardive ; définir la sémantique
  d'une session créée avant/après purge, prévenir la réintroduction de
  l'ancienne génération ; ni perte de nouvelle session légitime ni purge
  partielle annoncée comme totale.
- Import annulé dans A et session sauvegardée dans B ; aucune mutation issue
  de l'annulation. Fusion/restore simultanés : vérifier politique explicite,
  protéger les données en cas de conflit ; pas de fusion silencieuse destructive.
- Rétention des 200 sessions, replays bornés à 5 et transactions interrompues,
  double ouverture/upgrade IDB, fermeture/blocked/versionchange, stockage plein
  sur un support, nouvelle session avant fin de récupération.
- Synchronisation UI stats/historique/réglages et record du bon mode,
  changements de date Tahiti, mise à jour service worker avec deux onglets.
  Vérifier aussi si le navigateur permet deux sessions caméra simultanées :
  si la limitation est justifiée, signaler clairement sans écraser le run
  d'un autre onglet.

Si reproduction : ajouter régression en échec avant correctif. Préférer
une transaction durable, read-modify-write atomique, révisions et tombstones,
selon l'architecture existante. Examiner BroadcastChannel/Web Locks uniquement
comme aides avec détection de support et stratégie de repli correcte ; ne pas
traiter un message inter-onglets ou un verrou localStorage fragile comme une
garantie d'atomicité. Ne pas modifier schéma ou format d'export sans besoin,
migration et tests. Tester Chromium et si possible WebKit/Firefox. Conserver
les tests d'erreurs de quota, d'import et d'historique existants. **Sortie L9 :**
résultat reproductible par scénario, défauts réels corrigés, politique de
concurrence documentée et pas de perte de données masquée.

## 6 — L10 P2 : mesures et optimisation adaptative

Ne pas partir du principe que la régulation est absente : modules/pose-scheduler.js
possède déjà cible 24 Hz, borne basse, limitation thermique selon latence
d'inférence et récupération. Lire son contrat et modules/modes.js,
pose-worker-client.js, pose-state.js, video.js, motion-sample.js et session-core.js.
Le scheduler estime la charge, pas la température physique mesurée du téléphone.

Commencer par profilage reproductible, à modèle et scénario égaux :
- Mesurer fréquence vidéo, fréquence réelle d'analyse, p50/p95 des inférences,
  délai et âge de pose, rejet, frames utiles, temps de rendu ; distinguer
  rendu et inférence, Worker et fallback principal, lite et full.
- Examiner la réaction aux charges lentes, oscillantes, à l'arrière-plan, à
  l'arrêt caméra, reprise et changement de modèle. Préserver un seul inflight,
  annulation des requêtes et tokens de session.
- Ajouter une fixture d'horloge contrôlée couvrant seuils/hystérésis existants,
  maintien de la cadence moyenne, fallback et réinitialisation. Ne pas
  extrapoler un test à toute vitesse de mouvement (aliasing).
- Réexécuter test-motor-v2.js, test-counter-synth.js, test-pose-scheduler.js,
  test-c-worker-client.js, test-pose-worker-integration.js,
  test-c-modes-lifecycle.js, test-motion-mode-integration.js,
  test-fun-fps-e2e.py, test-worker-cap.py, test-perf-render.py,
  test-leak-cycles.py. Garder les seuils historiques tant qu'une mesure
  documentée et une décision ne justifient pas un changement.
- Comparer avant/après à protocole identique. Ne pas optimiser sur le nombre
  de FPS en sacrifiant les cycles détectés, la latence ou le confort. Ne
  pas changer de modèle automatiquement au milieu d'une session ni réutiliser
  la calibration d'un modèle incompatible. Les changements de définition
  de score exigent une migration/version indépendante ; un simple gain de
  performance ne justifie pas un bump arbitraire.

**Sortie L10 :** profilage et preuves, optimisation ciblée seulement si gain
démontré et aucune régression dans la matrice. Ne pas affirmer autonomie,
chauffe ou précision sur mobile à partir d'un PC ou d'une caméra simulée.

## 7 — L11 : terrain, sécurité, publication

L'agent peut préparer, vérifier et documenter ; les validations impliquant
personnes, appareils et décisions nécessitent leur participation. Suivre
[FIELD-VALIDATION.md](FIELD-VALIDATION.md) : matrice pilote 48 essais proposés
(36 couples/scénarios + 12 difficiles), plusieurs adultes volontaires,
référence de cycles indépendante, modèle/commit/appareil/conditions notés.
Ne pas committer vidéos, données nominatives ou résultats bruts privés.
Utiliser tools/field_evaluate.py sur output/field-trials.json.
L'analyse des totaux ne distingue pas les cycles manqués/extra qui se
compensent dans une même fenêtre ; préparer annotation temporelle et
appariement si nécessaire avec l'enseignant. Ne pas inventer une donnée.

Téléphones : iPhone/Safari, Android courant, Android modeste ; vrai HTTPS,
permissions, interruption, reprise, installation, mode avion après acquisition,
migration full, rétention/replay/export, zoom, VoiceOver/TalkBack. Capturer
les résultats PASS/FAIL/NOT_RUN, appareils/versions, pas des visages.
Les objectifs historiques de précision (<5 %, seuil <10 %) sont des cibles,
pas des résultats ; confirmer le protocole et seuils avant interprétation.
Une moyenne globale ne masque pas une condition défaillante.

Hébergement : ne pas servir le clone complet. Valider en préproduction le
paquet public, GET et MIME JS/MJS/WASM, HTTPS/CSP document et Worker,
frame-ancestors, nosniff, permissions, cache SW et absence de ressources
privées. Contrôler le réseau pendant les sessions. Les règles .htaccess ne
s'appliquent pas à tous les hébergeurs (dont GitHub Pages). Ne pas déployer
à partir d'une URL de production devinée. Conserver un plan de correction en
avant : IndexedDB v3 peut empêcher l'ouverture par une ancienne version ;
pas de promesse de rollback transparent. Vérifier les droits de diffusion,
licence du code, domaine, métadonnées absolues et démonstrations culturelles.
Le propriétaire décide de la fusion et de la diffusion.

## 8 — Organisation de travail, qualité, preuves et clôture

### 8.1 Parallélisation

Après baseline L5, L6 (UX/runtime) et L7 (outils) peuvent être confiés à des
worktrees distincts. L8 diagnostic et L9 stockage peuvent avancer sur des
branches séparées, mais réserver settings.js, storage.js, les trois modes
et les artefacts générés à un intégrateur par lot. L10 dépend des preuves
de baseline et du contrat de diagnostics ; ne pas modifier le moteur
simultanément avec une refactorisation de session. Un agent transversal
peut relire tests, confidentialité, a11y et documentation. Si aucun sous-agent
n'est disponible, traiter séquentiellement ; ne pas en inventer.

### 8.2 Rituel obligatoire après chaque lot

1. git diff --check, relire les diffs et vérifier absence de données privées.
2. Tester la régression précise avant/après. Garder les tests des précédents
   lots. Pour toute modification du runtime, npm run build puis
   npm run test:ci, Chromium racine et sous-chemin, et tests de domaine utiles.
   Si un test global ne peut pas être exécuté, indiquer NOT_RUN/raison.
3. Vérifier les sorties générées, les liens de documentation et le vrai
   périmètre des fichiers. Les tests d'un lot isolé ne suffisent pas à
   valider le résultat combiné ; retester l'intégration.
4. Mettre à jour STATUS (faits et preuves), ROADMAP (états/dépendances),
   PROJECT-MEMORY (décisions/état/relais). Les anciens plans restent archives.
   Consigner les choix faits sans instruction et les validations humaines.
5. Commits logiques (fix, feat, test, docs, build). Ne pas mettre à jour la
   branche distante avant d'avoir vérifié qu'elle n'a pas divergé. Faire un
   push normal de la branche de travail, puis vérifier le SHA distant et
   l'état de la PR. Pas de force, pas de fusion automatique. Si accès refusé,
   conserver les commits localement, indiquer SHA et blocage exact, ne pas
   annoncer de push réussi.
6. Sur un commit de release propre, reproduire la chaîne build/check/tests,
   paquet, verify_release et matrice navigateurs ; prendre note de tous les
   codes de sortie. Les documents peuvent être ajoutés ensuite avec lien
   explicite au SHA du runtime testé. Ne pas annoncer un build différent
   comme s'il avait déjà été testé.

### 8.3 Modèle de compte rendu à remplir

~~~text
Lot / date Tahiti :
SHA de départ :
SHA source testé / arbre :
SHA de fin / branche / PR :
État Git propre ? :
Fichiers modifiés / ID(s) :
Bug reproduit et impact :
Solution, compatibilité et migrations :
Commandes + versions + exit codes :
Tests PASS / FAIL / SKIP / NOT_RUN (par scénario) :
Éléments réellement vérifiés en navigateur / simulés / appareils :
Artefacts générés / cache / paquet / SHA256 :
CI distante et cause constatée :
Risques / décisions prises / points humains :
Prochain lot précis :
~~~

Définition de « terminé » : correction réelle et preuve attachée à sa version,
ou impossibilité clairement consignée avec la prochaine action. Ne pas se
contenter de déplacer des lignes dans la roadmap. Ne pas cacher les
régressions ou les tests non lancés. Faire tout ce qui est réalisable dans
l'environnement autorisé, sans toucher aux données des utilisateurs ni
produire de validations imaginaires.
