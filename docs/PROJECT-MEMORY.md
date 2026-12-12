# Mémoire projet canonique · Ori-Challenge

Mise à jour du relais : 9 décembre 2026 (heure de Tahiti).
Ce fichier conserve les décisions, l'état technique et les limites entre
agents. Le journal des preuves détaillées est [STATUS.md](STATUS.md) ;
le plan exécutable est [LOCAL-AGENT-HANDOFF.md](LOCAL-AGENT-HANDOFF.md).
Les états ci-dessous sont datés, pas des affirmations sur un futur checkout.

## Identité et état Git

| Élément | Valeur |
|---|---|
| Projet | Ori-Challenge / Fa'arapu, pratique ludique du 'ori Tahiti |
| Dépôt | https://github.com/VaiariiTepa/ori-challenge |
| Version applicative | 0.4.0 |
| Branche cible des travaux | fix/fiabilisation-audit-2026-12 |
| PR | [#1](https://github.com/VaiariiTepa/ori-challenge/pull/1), ouverte, non fusionnée lors de la vérification |
| Base PR | audit/correctifs-multiangle |
| Audit initial | 7f496323eac3d5d1d565b59ccc7683e938c1245b |
| Dernier snapshot technique avant relais | f420fa38c65904d13dec0b9b1bf055dbc1d8d3b5 |
| Arbre de ce snapshot | 1bcaebf2eec3eec95209d5c7d6c1124d67b58b2e |
| Taille PR avant relais | 5 commits, 140 fichiers modifiés |
| Dernier push de ce snapshot | [48415054811](https://github.com/VaiariiTepa/ori-challenge/actions/runs/48415054811), échec, étapes détaillées non disponibles ; suite étendue ignorée |

Le commit de relais modifie la documentation et les instructions uniquement.
Le SHA du relais est à relever avec git rev-parse HEAD après le checkout ;
ne pas verrouiller le travail sur un SHA ancien si la branche a avancé.
Le dépôt distant est la référence : ne pas supposer que le travail local
d'un autre agent est déjà poussé.

## Vision et décisions à conserver

- Application web/PWA de danse, en français, sans compte ni serveur de calcul.
  Challenge et Rythmé : tours/cadence selon la configuration. Fun : points de
  danse libre et effets, jamais présentés comme des tours de fa'arapu.
- Respect du 'ori Tahiti : score, XP, niveaux et cadence sont des repères dans
  l'application, pas un jugement de la technique ou de la valeur artistique.
  Un enseignant valide les démonstrations, formulations culturelles et
  définitions de référence ; ne pas inventer des règles ou traductions.
- Simplicité : ES modules natifs, zéro dépendance npm requise, assets et
  MediaPipe 1.0.1 locaux, Worker et repli principal. Le modèle Équilibré/lite
  est le chemin initial ; Précis/full se télécharge à la demande.
- Confidentialité : images traitées sur appareil ; replays locaux optionnels,
  pas d'analytics ni envoi de landmarks. Aucune donnée privée dans Git.
- Version applicative = package.json ; version de mesure indépendante. Build
  reproductible de trois artefacts et hash de cache calculé automatiquement.
- Conserver le choix de la licence applicative et du domaine comme décisions
  propriétaire, avec contrôle des licences et autorisations des tiers.

## Travail accompli, ne pas recommencer aveuglément

| Lot | État et référence |
|---|---|
| L0–L4 : audit de 28 constats (9 P1, 18 P2, 1 P3) | Corrections implémentées, registre par ID dans STATUS.md. Validation physique non effectuée. |
| Runtime consolidé | Snapshot de preuve d0b7f8ae544b4f6746abdcf15ba9dddaa1018bf7 ; résultats ci-dessous. |
| Documentation/preuves de validation | 3d4542bca09ad85e59dd4cdaae9aa03101c4625c |
| Paquet public et outil d'évaluation terrain | [827a903](https://github.com/VaiariiTepa/ori-challenge/commit/827a903991dc6c78e71c52a17ac5810e40eb1e70) ; 8 tests ciblés de fixtures réussis selon STATUS. |
| Vérification du paquet, matrice multi-navigateurs, spécification pédagogique | [f420fa3](https://github.com/VaiariiTepa/ori-challenge/commit/f420fa38c65904d13dec0b9b1bf055dbc1d8d3b5) ; 15 tests ciblés de fixtures réussis selon STATUS. |
| Relais local | Mémoire, plans, priorités et procédures actualisés ; pas de changement de runtime. |

Les deux derniers lots techniques n'ont pas modifié le runtime testé ; ils ont
ajouté des outils et des documents. Leur tests locaux de fixtures ne remplacent
pas une exécution complète de la branche actuelle. Aucun vrai paquet construit
ni lancement réel des six scénarios multi-navigateurs n'a été attesté.
Les améliorations pédagogiques sont rédigées mais pas intégrées au runtime.

## Contrats techniques non négociables

| Contrat | Détail |
|---|---|
| Calibration | Schéma v2, signal v2 ; caméra/modèle réellement chargé ; ancienne mesure ou changement incompatible impose recalibration. |
| Comptage | Fenêtre active, fraîcheur/âge des poses explicites ; une pose ne vaut pas deux analyses. Accélération après calibration lente couverte. |
| Fréquence | Cadence vidéo distincte de fréquence d'inférence. Scheduler déjà adaptatif : cible 24 Hz, bornes/état thermique existants. Ne pas introduire une seconde boucle de régulation sans mesure. |
| Pauses | Interruption caméra, visibilité et dialogue peuvent se superposer ; temps actif et médias suspendus sans double reprise ni double comptage. |
| Résultat | duration configurée, elapsedDuration active, completed ; tentative incomplète visible et XP/pratique selon contrat, pas record/défi quotidien/VS éligible. |
| Mesures | Challenge, Rythmé et Fun v2 ; v1 conservée sans recalcul ; séparation durée/profil/tempo/unité/version. |
| Données | IndexedDB ori-challenge-db v3 (history, videos, state), réconciliation localStorage, journal de suppressions comparé à la révision de naissance (L9) ; 200 sessions, 5 replays ; cumuls distincts, durée historique minimale si perdue. |
| Import | v1/v2/v3 vers export v3, validation, annulation sans mutation, fusion/restauration distinctes ; pas de calibration étrangère supposée valide ; export sans vidéos. |
| Hors ligne | Premier accès en ligne nécessaire ; installation shell atomique et complète, ancien cache si mise à jour échoue ; modèle full compatible conservé séparément. |
| Navigation | Une seule surface interactive même pendant morph ; écran inactif inert/hidden/aria-hidden, focus et modales cohérents. |
| Déploiement | 66 fichiers publics prévus au snapshot (environ 39,8 Mo bruts) ; vérifier paquet réel, empreintes et notices, ne jamais servir le clone complet. |

## Preuves historiques et limites

Au 3 décembre 2026, STATUS.md rattache la suite complète au snapshot d0b7f8a,
arbre 47ee81f6f68ff6c796e33b4b942f0a91c86144ef et build
ori-challenge-ve56e53564c. Node 20.20.2, Python 3.12.16, Playwright 1.62.0,
Chrome for Testing headless 158.0.8127.107 sous Linux.
56 suites Node, 1502 assertions, 43 modules vérifiés, 4 scripts Python statiques ;
23 scénarios Chromium racine + 8 socle sous-chemin, aucun échec/ignoré selon
le registre. 10 cycles sans ressource de session résiduelle dans le scénario ;
contrôles tactiles/axe sur huit écrans. Fun synthétique 9100/9110/9100 à 15/30/60
images/s (écart 0,11 %, seuil de test 1 %). Ces chiffres ne sont pas un benchmark
sur téléphones réels. Les 8 + 15 nouveaux tests Python des lots suivants sont
des cas de fixtures, pas 23 scripts supplémentaires.

Le blocage historique de GitHub Actions était signalé par l'infrastructure
(facturation/compte) avant les étapes. Le lancement 48415054811 est confirmé
en échec sans détails d'étapes ; ne pas supposer que la cause est toujours
identique sans lire les annotations. Le clone intégral était inaccessible à
l'agent distant ; la prochaine exécution locale doit lever ce doute.

## Travail restant et responsabilités

L5 : reprendre branche et baseline complète. L6 : pédagogie réelle, trois
modes et onboarding. L7 : paquet + vérification + six navigateurs/chemins.
L8 : diagnostic local exportable et minimisé. L9 : concurrence multi-onglets
à reproduire avant correction. L10 : profilage et éventuelle optimisation
adaptative sur preuves. L11 : préproduction et validations humaines.

**Relais local du 9 décembre 2026 (suite)** : L5, L6 et L7 exécutés sur
clone Windows depuis `eaa37e7` — baseline complète reproduite (réserve :
cas symlink SKIP sous Windows non élevé), pédagogie intégrée (commit
`1f0d097`), paquet réel vérifié et matrice 6/6 (commit `edfe02f`, après
correction d'une fausse bannière de mise à jour PWA sous WebKit détectée
par la matrice). Preuves détaillées dans STATUS.md (« Reprise locale »).
Restent L8, L9, L10, puis L11 ; la CI distante du nouveau HEAD est à
relire après push, sans PASS revendiqué par avance.

Le propriétaire a demandé une amélioration complète réalisable par agent IA.
Priorité au code/test réel plutôt qu'aux listes répétées ; les lots humains
restent à préparer sans déclarer leur réussite. Ne pas fusionner ni déployer
la PR, ni intervenir sur la facturation, sur la seule base de cette mémoire.
Voir les critères détaillés et ordre dans [ROADMAP.md](ROADMAP.md) et
[LOCAL-AGENT-HANDOFF.md](LOCAL-AGENT-HANDOFF.md).

## Direction UI/UX retenue — Ahi Flow

Décision propriétaire du 9 décembre 2026 : Ahi Performance évolue en Ahi
Flow, avec boutons capsules et cartes généreusement arrondies inspirés
d'iOS, palette volcan/corail/or/nacre, personnalité polynésienne sportive,
et priorité absolue au confort cognitif. Voir le
[cahier des charges canonique Ahi Flow](AHI-FLOW-UI-UX.md).
Le style cible est décidé ; la réalisation et les validations restent
à effectuer. Le propriétaire rapporte l'installation locale des cinq
Skills Impeccable, UI/UX Pro Max, Taste Skill, Frontend Design et Emil
Kowalski : vérifier leur présence/versions, produire cinq revues
indépendantes et contradictoires, puis arbitrer et intégrer un seul
design cohérent (AHF-0 à AHF-4). Respecter L6 déjà intégré et les
contrats de mesure, données, confidentialité et accessibilité.
Le choix de direction ne vaut ni preuve de tests ni accord de déploiement.

**Réalisation du 9 décembre 2026 (AHF-0 à AHF-3, partielle)** : baseline capturée
sur `81e2f26` dans un worktree séparé (8 profils, 0 erreur) ; quatre revues
indépendantes reçues (Taste, UI/UX Pro Max, Frontend Design, Emil Kowalski),
arbitrages consignés dans [AHI-FLOW-SKILLS-REVIEW.md](AHI-FLOW-SKILLS-REVIEW.md).
Implémentation : couche `styles/ahi-flow.css` (tokens, rayons, surfaces pleines,
palette additive `ahi`, mouvement), navigation à trois destinations, compte à
rebours annoncé et annulable, inertie des modales, replay accessible, focus
visible. Décisions structurantes : Ahi Flow est une **cinquième palette** (les
quatre existantes et leurs identifiants stockés sont intacts) et le **matériau**
(plus de blur, plus de reflet animé) est migré pour toutes les palettes.
La revue Impeccable, les courbes de transition, la proportion chromatique et les
mesures de friction restent à faire (AHF-4).

**Recette AHF-4 :** correction du banc de captures (schéma v2 et vérificateur
autonome). Voir STATUS.md pour les commandes et les limites. Ne pas traiter
les anciens rapports v1, qui pouvaient masquer des erreurs, comme une
nouvelle recette complète. Exécution du producteur, D05/D21/D22 et autres
critères de sortie restent ouverts.

**11 décembre 2026 (Claude, banc cloud Chromium)** : AHF-4 D05/D21/D22
appliqués (`d36e733`, sprite SVG de 31 icônes), L9 défaut reproduit et
corrigé (`05d8ae0` : une modification concurrente ne fait plus revivre une
session supprimée ou un historique vidé ; révision de naissance
`_createdRevision`, interne, hors export), L8 diagnostic local livré
(`367bdba`, [DIAGNOSTIC.md](DIAGNOSTIC.md)). Preuves et limites dans
STATUS.md. Restent : revue finale des cinq Skills sur le poste, matrice
Firefox/WebKit et paquet, L9 (upgrade IDB, quota, SW), L10, L11, CI
distante (aucun accès GitHub depuis ce banc).

## Comment maintenir cette mémoire

À chaque reprise, vérifier HEAD, PR et commits concurrents ; marquer ce qui est
nouveau avec une preuve. Après chaque lot, noter le SHA réellement testé,
les versions d'outils, les commandes et codes de sortie, le périmètre, les
échecs et tests non exécutés, la décision technique, les migrations et le
prochain lot. Ne pas réécrire les chiffres historiques comme s'ils étaient
les résultats d'une nouvelle exécution. Les traces privées restent hors Git.
