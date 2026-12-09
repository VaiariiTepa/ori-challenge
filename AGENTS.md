# Instructions de reprise — Ori-Challenge

**À lire avant toute modification.** Ce fichier est le point d'entrée commun
aux agents locaux (Codex, Claude Code, Antigravity, OpenCode, WorkBuddy, etc.).
Il ne remplace pas la vérification de l'état Git réel.

## Direction artistique active : Ahi Flow (9 décembre 2026)

**Lire impérativement [AHI-FLOW-UI-UX.md](docs/AHI-FLOW-UI-UX.md) avant tout travail UI/UX.**
C'est le cahier des charges cible choisi par le propriétaire : Ahi Performance
adouci, formes arrondies façon iOS, réduction de la friction cognitive,
navigation simple, confiance, accessibilité et conservation des fonctionnalités.
Il prévaut sur les anciennes orientations esthétiques du DESIGN-SYSTEM, sans
annuler leurs contrats techniques ou les preuves existantes.

Mission AHF-0 à AHF-4 : confronter les cinq Skills installés localement
(Impeccable, UI/UX Pro Max, Taste Skill, Frontend Design, Emil Kowalski),
vérifier leur disponibilité réelle, consigner les revues indépendantes et
arbitrages dans docs/AHI-FLOW-SKILLS-REVIEW.md, puis réaliser une refonte
cohérente des 13 écrans, fenêtres et états. Ne pas simuler l'utilisation
d'un Skill, supprimer de fonction ou modifier les mesures pour embellir l'UI.
Les lots L5/L6/L7 sont documentés comme exécutés localement ; vérifier les
preuves et le HEAD, poursuivre L8/L9/L10 et coordonner la refonte sans
régression. Ne pas partir d'une ancienne baseline par inadvertance.

## 1. Reprendre au bon endroit

- Dépôt : https://github.com/VaiariiTepa/ori-challenge
- Branche de travail : `fix/fiabilisation-audit-2026-12`
- PR : https://github.com/VaiariiTepa/ori-challenge/pull/1
- Dernier commit technique connu avant le relais : `f420fa38c65904d13dec0b9b1bf055dbc1d8d3b5`.
- La PR était ouverte et non fusionnée au moment du relais. Vérifier son état,
  les commits plus récents et la branche distante avant d'écrire. Ne pas
  repartir de master ni de la branche par défaut par inadvertance.

Lire, dans cet ordre :

1. [Mémoire projet](docs/PROJECT-MEMORY.md) — état, décisions et preuves.
2. [Consigne détaillée de reprise locale](docs/LOCAL-AGENT-HANDOFF.md) —
   **mission exécutable**, commandes, fichiers, scénarios et critères.
3. [Roadmap actuelle](docs/ROADMAP.md) — ordre des lots et dépendances.
4. [Registre des 28 constats](docs/STATUS.md) — éviter de recommencer l'audit.
5. [Calibration pédagogique](docs/CALIBRATION-PEDAGOGY.md),
   [livraison](docs/RELEASE-CHECKLIST.md) et [tests terrain](docs/FIELD-VALIDATION.md)
   selon le lot.

Les anciens audits et progress.md sont historiques ; ne pas traiter leurs
listes comme le backlog actuel. L'ancienne mémoire spécifique WorkBuddy
n'est pas la référence commune du dépôt.

## 2. Règles de modification

- JavaScript natif ES modules, PWA, analyse locale, MediaPipe 1.0.1 embarqué.
  Pas de réécriture de framework, de nouvelle dépendance runtime ou de
  télémétrie sans justification et décision.
- Respecter les données existantes : export v3 (import v1/v2/v3), IndexedDB v3,
  métriques v2 des trois modes, calibration du signal v2, historique et replays.
  Ne jamais effacer un profil utilisateur pour faire passer un test.
- Ne pas modifier les seuils ou versions de mesure pour un changement de texte.
  Les scores sont des estimations de pratique et non une évaluation artistique.
- Modifier les sources : index.template.html, sw.template.js, styles/*.css,
  modules/*.js. Générer index.html, styles/app.css et sw.js avec npm run build.
  Version applicative dans package.json. Aucun hash de cache bricolé.
- Tester sur un checkout complet ; ne pas substituer des binaires factices aux
  modèles, WASM ou polices. Un test sauté ou indisponible n'est pas réussi.
- Ne pas committer output/, logs, replays, sauvegardes privées, tokens, clés,
  données de participants. Utiliser des fixtures fictives.
- Paralléliser seulement les lots indépendants, avec branches/worktrees et
  propriétaire par fichier ; intégrer puis retester l'ensemble.
- Push normal sur la branche de travail après vérification de l'ascendance.
  Aucun force-push, reset destructif, merge dans la branche par défaut,
  déploiement, modification de facturation ou publication de données privées.

## 3. Mission et preuve

Commencer par L5 (baseline locale), puis L6 (pédagogie réelle dans l'app)
et L7 (paquet réel et matrice de navigateurs). Continuer L8/L9/L10 si les
conditions sont réunies. Voir la consigne détaillée. Ne pas s'arrêter à une
nouvelle liste de recommandations quand une correction est réalisable.
Ne pas simuler un PASS en terrain, ni attendre indéfiniment un service bloqué.

Après chaque lot : tests ciblés, build/check et suite appropriée, commits
lisibles, mise à jour des états et preuves dans docs/STATUS.md,
docs/PROJECT-MEMORY.md et docs/ROADMAP.md. Mentionner commit source, environnement,
commande, code de sortie, échecs/ignorés, limites et prochaine action. Ne pas
écraser les preuves historiques. Mettre à jour la PR #1 et transmettre un bilan
au propriétaire. Les décisions culturelles, de licence, de domaine et de
publication finale restent à confirmer.
