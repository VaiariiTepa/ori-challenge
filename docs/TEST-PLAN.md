# TEST-PLAN — Ori-Challenge

> **Relais décembre 2026 :** les tableaux A–E et leurs anciennes coches sont
> des critères et résultats historiques ; ne pas les prendre pour les résultats
> du HEAD actuel. Pour les preuves 0.4.0 voir [STATUS.md](STATUS.md), pour le
> backlog et la recette active [ROADMAP.md](ROADMAP.md) et
> [LOCAL-AGENT-HANDOFF.md](LOCAL-AGENT-HANDOFF.md). Les cibles de précision
> et la validation culturelle/terrain restent ouvertes. La procédure F et G
> ci-dessous est actualisée.

> Plan de tests et de validation qualité (Phase 11).
> Source des critères : PLAN-REFONTE.md §15 (155 critères : 31 principaux + 124 détaillés).
> Légende : ✅ vérifié en navigateur (desktop) · 🔲 à vérifier sur device (HTTPS) · ⚠️ partiel

**Statut** : Features 1-6 livrées. Tests desktop effectués, tests device en attente.

---

## A. CRITÈRES PRINCIPAUX (31)

### A.1 Mode Challenge (OC-01 → OC-10)

| ID | Critère | Cible | Seuil | Statut |
|----|---------|-------|-------|--------|
| OC-01 | Comptage précis (cadence 1-5/s) | Erreur < 5% | < 10% | 🔲 device |
| OC-02 | Calibration adaptative | 3 mouvements suffisent | < 5 | 🔲 device |
| OC-03 | Détection angle face/dos | ≤ 35° | ≤ 35° | 🔲 device |
| OC-04 | Durée session 15/30/60s | ± 0.5s | ± 1s | ✅ code |
| OC-05 | Records persistants | Sauvés après fermeture | 100% | ✅ |
| OC-06 | 3 profils vitesse | Distinguables | Pas de confusion | ✅ |
| OC-07 | FPS pendant le run | ≥ 60 fps | ≥ 30 fps | 🔲 device |
| OC-08 | Pas de faux positifs | < 1 rêve/session | < 3 | 🔲 device |
| OC-09 | Pas de faux négatifs | < 1 manqué/10 | < 2 | 🔲 device |
| OC-10 | Time to Interactive | < 2s | < 3s | ✅ |

### A.2 Mode Fun (FN-01 → FN-04)

| # | Critère | Cible | Seuil | Statut |
|----|--------|-------|-------|--------|
| FN-01 | Points Fun calculés (complexité×vitesse×variété) | 100% | 100% | ✅ code |
| FN-02 | Magique non désactivable en Fun | Toujours actif | 100% | ✅ |
| FN-03 | Effets plus fréquents en Fun | ≥ 2× | ≥ 1.5× | ✅ |
| FN-04 | Défis surprises | ≥ 1/session | ≥ 50% | ⚠️ config |

### A.3 Mode Rythmé (RY-01 → RY-05)

| # | Critère | Cible | Seuil | Statut |
|----|--------|-------|-------|--------|
| RY-01 | Sync musique/cadence | < 200ms | < 500ms | 🔲 device |
| RY-02 | Mapping BPM cohérent | 1-5/s → 84-180 | Progressif | ✅ |
| RY-03 | Import musique | Fonctionne | 100% | 🔲 device |
| RY-04 | Sélection passages | Ergonomique | 100% | ✅ code |
| RY-05 | Musique dans replay | Présente | 100% | 🔲 device |

### A.4 Mode Magique (MG-01 → MG-06)

| # | Critère | Cible | Seuil | Statut |
|---|--------|-------|-------|--------|
| MG-01 | Emoji apparu au bon moment | < 100ms | < 200ms | 🔲 device |
| MG-02 | Bon pack pour le mouvement | 100% | 100% | ✅ |
| MG-03 | Départ du bon point squelettique | < 5% | < 10% | 🔲 device |
| MG-04 | Nombre dynamique (1-5) | Adapté | 100% | ✅ code |
| MG-05 | Nettoyage automatique | 0 orphelin | ≤ 2 | ✅ code |
| MG-06 | Mode Fun exagéré | ≥ 2× | ≥ 1.5× | ✅ |

### A.5 Performance (PF-01 → PF-06)

| # | Critère | Cible | Seuil | Statut |
|---|--------|-------|-------|--------|
| PF-01 | First Contentful Paint | < 0.5s | < 1s | ✅ |
| PF-02 | Time to Interactive | < 2s | < 3s | ✅ |
| PF-03 | Animation frame rate | 60 fps | ≥ 30 fps | 🔲 device |
| PF-04 | Battery drain | ≤ 5%/15min | ≤ 10% | 🔲 device |
| PF-05 | Offline | Fonctionne | 100% | 🔲 device |
| PF-06 | PWA installable | Fonctionne | 100% | 🔲 device |

## B. CRITÈRES DÉTAILLÉS (124)

### B.1 Earcons (EC-01 → EC-12)

| # | Critère | Statut |
|---|---------|--------|
| EC-01 | Latence sonore < 50ms | 🔲 device |
| EC-02 | Volume adaptatif | 🔲 device |
| EC-03 | Chaque son unique | ✅ |
| EC-04 | Pas de son manquant | ✅ |
| EC-05 | Désactivation fonctionnelle | ✅ |
| EC-06 | Mixage musique + earcons | 🔲 device |
| EC-07 | Son enregistré dans replay | 🔲 device |
| EC-08 | Retour haptique | 🔲 device |
| EC-09 | Vib désactivée si toggle off | ✅ code |
| EC-10 | 3 pistes distinctes | ✅ |
| EC-11 | Import musique | 🔲 device |
| EC-12 | Sélection passages | ✅ code |

### B.2 Accessibilité (AX-01 → AX-08)

| # | Critère | Statut |
|---|---------|--------|
| AX-01 | Contraste ≥ 4.5:1 | ✅ |
| AX-02 | Taille tactile ≥ 44px | ✅ |
| AX-03 | Focus visible | ✅ |
| AX-04 | Navigation clavier complète | ✅ |
| AX-05 | prefers-reduced-motion | ✅ |
| AX-06 | aria-label boutons icônes | ✅ |
| AX-07 | Screen reader compatible | ❌ non prévu — décision produit 2026-08-15 (app caméra de danse ; le socle automatisé AA reste en place) |
| AX-08 | Indicateur FPS non-bloquant | ✅ |

### B.3 Historique (HT-01 → HT-10)

| # | Critère | Statut |
|---|---------|--------|
| HT-01 | Sauvegarde session | ✅ |
| HT-02 | Chargement historique < 500ms | ✅ |
| HT-03 | Suppression session | ✅ |
| HT-04 | Vider historique | ✅ |
| HT-05 | Replay vidéo | 🔲 device |
| HT-06 | Migration ancien format | ⚠️ |
| HT-07 | Filtre par mode | ✅ |
| HT-08 | Courbe progression | ✅ |
| HT-09 | Miniatures vidéos | 🔲 device |
| HT-10 | Détail session complet | ✅ |

### B.4 Partage (SH-01 → SH-08)

| # | Critère | Statut |
|---|---------|--------|
| SH-01 | Web Share API | 🔲 device |
| SH-02 | Fichier vidéo joint | 🔲 device |
| SH-03 | Fallback download | ✅ code |
| SH-04 | Carte PNG générée | ⚠️ |
| SH-05 | Import galerie iOS | 🔲 device |
| SH-06 | Import galerie Android | 🔲 device |
| SH-07 | Partage image | ⚠️ |
| SH-08 | Partage vidéo réseaux | 🔲 device |

*Note : le partage (SH) est partiellement implémenté (facilement), la carte énum/PNG n'est pas encore développée — à compléter.

### B.5 Onboarding (OB-01 → OB-08)

| # | Critère | Statut |
|---|---------|--------|
| OB-01 | Affiché au 1er lancement | ✅ |
| OB-02 | Passable | ✅ |
| OB-03 | 3 écrans max | ✅ |
| OB-04 | Compris du 1er coup | 🔲 device |
| OB-05 | Pas affiché au 2e lancement | ✅ |
| OB-06 | Démo détection | ✅ |
| OB-07 | Démo calibration | ✅ |
| OB-08 | Démo résultat | ✅ |

### B.6 Compatibilité (CP-01 → CP-10)

| # | Critère | Statut |
|---|---------|--------|
| CP-01 | iOS Safari 16+ | 🔲 device |
| CP-02 | Android Chrome 90+ | 🔲 device |
| CP-03 | Desktop Chrome | ✅ |
| CP-04 | Desktop Firefox | ✅ |
| CP-05 | Desktop Safari | 🔲 device |
| CP-06 | Orientation portrait — jamais en paysage (overlay tactile + lock caméra) | ✅ |
| CP-07 | HTTPS guide | ✅ |
| CP-08 | Hors-ligne (modèle local) | 🔲 device |
| CP-09 | PWA installable | 🔲 device |
| CP-10 | Service worker offline | ✅ (activated) |

### B.7 Rétention (RT-01 → RT-10)*

> *Les critères RT relèvent du produit (analytics, NPS) — non testables automatisés, mesures en conditions réelles.

| # | Critère | Statut |
|---|---------|--------|
| RT-01 | Taux retour J+1 | 🔲 post-launch |
| RT-02 | Taux retour J+7 | 🔲 post-launch |
| RT-03 | Taux retour J+30 | 🔲 post-launch |
| RT-04 | Sessions/semaine | 🔲 post-launch |
| RT-05 | Durée moyenne session | 🔲 post-launch |
| RT-06 | Taux de partage | 🔲 post-launch |
| RT-07 | Onboarding complété | 🔲 post-launch |
| RT-08 | NPS | 🔲 post-launch |
| RT-09 | Notification quotidienne | ⚠️ non implémentée (v2) |
| RT-10 | Streak visible | ✅ |

### B.8 Gamification (GA-01 → GA-08)

| # | Critère | Statut |
|---|---------|--------|
| GA-01 | Streaks | ✅ |
| GA-02 | Succès débloqués (16) | ✅ |
| GA-03 | Défis du jour | ✅ |
| GA-04 | Niveaux de maîtrise | ⚠️ v2 |
| GA-05 | Goals proposés | ✅ |
| GA-06 | Succès visibles historique | ⚠️ |
| GA-07 | Animation déblocage succès | ⚠️ |
| GA-08 | Progression niveaux | ⚠️ v2 |

### B.9 Vidéo & Replay (VI-01 → VI-08)

| # | Critère | Statut |
|---|---------|--------|
| VI-01 | Enregistrement continu | 🔲 device |
| VI-02 | Overlay enrichi | ✅ code |
| VI-03 | Replay plein écran | ✅ code |
| VI-04 | IndexedDB 5 vidéos + auto-supp | ✅ |
| VI-05 | Chargement replay < 1s | 🔲 device |
| VI-06 | Export galerie | 🔲 device |
| VI-07 | Migration vidéos | ⚠️ |
| VI-08 | Vidéo+audio synchronisés | 🔲 device |

### B.10 Fun Détaillés (FD-01 → FD-06)

| # | Critère | Statut |
|---|---------|--------|
| FD-01 | Points base par complexité | ✅ |
| FD-02 | Points Fun en historique | ✅ |
| FD-03 | Multiplicateur cadence | ✅ |
| FD-04 | Multiplicateur variété + riff | ✅ |
| FD-05 | Boosts persistants | ✅ |
| FD-06 | Succès débloqués en Fun | ✅ |

### B.11 Stats (ST-01 → ST-08)

| # | Critère | Statut |
|---|---------|--------|
| ST-01 | Vue d'ensemble | ✅ |
| ST-02 | Courbe progression 7j/30j/90j | ✅ |
| ST-03 | Records par mode | ✅ |
| ST-04 | Records par jour/semaine | ⚠️ |
| ST-05 | Succès avec % | ✅ |
| ST-06 | Export PDF/CSV | ✅ (CSV) |
| ST-07 | Temps total | ✅ |
| ST-08 | Moyenne par mode | ✅ |

### B.12 Design & Ergonomie (DE-01 → DE-10)

| # | Critère | Statut |
|---|---------|--------|
| DE-01 | Stable skeleton | ✅ |
| DE-02 | Pas de layout shift | ✅ |
| DE-03 | Animations fluides | ✅ |
| DE-04 | Bouton retour universel | ✅ (automatisé : `python tests/test-back-full.py` — 24 étapes : tous les boutons, back partout, back non-stop → home, back matériel pendant le run, parcours complet caméra simulée, partage carte/vidéo, result-retry, toggles réglages, suppression détail) |
| DE-05 | Bouton Stop unique | ✅ |
| DE-06 | Réglages enrichis | ✅ |
| PA-01 | Sélecteur de palette (4 pastilles, radiogroup ARIA) | ✅ |
| PA-02 | Palette persistée + appliquée au rechargement | ✅ |
| PA-03 | Contrastes AA des 4 palettes (audit A5b, sombre + clair) | ✅ |
| PA-04 | Boutons tapa gravés : enfoncement < 150 ms, état visible | 🔲 device |
| DE-07 | Sélection caméra | ✅ |
| DE-08 | Mode "Pour toi" | ⚠️ v2 |
| DE-09 | Calibration persistée | ✅ |
| DE-10 | FPS conditionnel | ✅ code |

### B.13 Sauvegarde & Session (SV-01 → SV-05)

| # | Critère | Statut |
|---|---------|--------|
| SV-01 | Sauvegarde session 5s | ⚠️ v2 |
| SV-02 | Reprise session | ⚠️ v2 |
| SV-03 | Recharge auto mise à jour | ✅ |
| SV-04 | Animation mise à jour | ✅ |
| SV-05 | Version visible | ✅ (automatisé : `python tests/test-version.py` — splash + réglages + fallback index.html vs source unique `VERSION` dans settings.js) |

### B.14 Événements saisonniers (EV-01 → EV-05)

> Conçu pour être ajouté progressivement par Vaiarii (pack Heiva, Noël, etc.)

| # | Critère | Statut |
|---|---------|--------|
| EV-01 | Packs spéciaux | ✅ (9 packs) |
| EV-02 | Disponibilité progressive | ✅ |
| EV-03 | Heiva pack | ⚠️ à créer |
| EV-04 | Noël pack | ⚠️ à créer |
| EV-05 | Touailles pack | ⚠️ à créer |

### B.15 PWA & Offline (PW-01 → PW-07)

| # | Critère | Statut |
|---|---------|--------|
| PW-01 | manifest.json | ✅ |
| PW-02 | Service worker | ✅ |
| PW-03 | Installation écran d'accueil | 🔲 device |
| PW-04 | Offline complet | 🔲 device |
| PW-05 | Loader splashscreen | ✅ |
| PW-06 | Modèle MediaPipe téléchargé | ⚠️ |
| PW-07 | Mise à jour service worker | ✅ |

## C. RÉCAPITULATIF

| Domaine | Critères | ✅ vérifié | 🔲 device | ⚠️ partiel/v2 |
|---------|----------|----------|-----------|---------------|
| Challenge | OC 10 | 4 | 6 | 0 |
| Fun | FN 4 | 3 | 0 | 1 |
| Rythmé | RY 5 | 2 | 3 | 0 |
| Magique | MG 6 | 3 | 3 | 0 |
| Performance | PF 6 | 3 | 3 | 0 |
| Earcons | EC 12 | 6 | 6 | 0 |
| Accessibilité | AX 8 | 7 | 1 | 0 |
| Historique | HT 10 | 6 | 3 | 1 |
| Partage | SH 8 | 1 | 4 | 3 |
| Onboarding | OB 8 | 7 | 1 | 0 |
| Compatibilité | CP 10 | 7 | 3 | 0 |
| Rétention | RT 10 | 1 | 0 | 9 |
| Gamification | GA 8 | 4 | 0 | 4 |
| Vidéo & Replay | VI 8 | 3 | 4 | 1 |
| Fun Détaillés | FD 6 | 6 | 0 | 0 |
| Stats | ST 8 | 7 | 0 | 1 |
| Design & Ergonomie | DE 10 | 9 | 0 | 1 |
| Sauvegarde & Session | SV 5 | 2 | 0 | 3 |
| Événements saisonniers | EV 5 | 2 | 0 | 3 |
| PWA | PW 7 | 5 | 2 | 0 |
| **TOTAL** | **155** | **100** | **37** | **18** |

---

## D. AUTRES VALIDATIONS

- [ ] Dernier pass git : `git status` propre, commit de la feature courante effectué
- [ ] Syntaxe ESM : `node --input-type=module --check` sur modules/*.js → OK
- [ ] `node --check sw.js` → OK (worker script, pas module)
- [ ] Tests automatisés permanents (serveur XAMPP actif) :
  - [ ] `python tests/test-version.py` — version splash/réglages/fallback vs `settings.js` (SV-05)
  - [ ] `python tests/test-back-full.py` — navigation complète : boutons, back partout, back non-stop → home, parcours run (caméra simulée) (DE-04)
  - [ ] `python tests/check-boot.py` — boot + navigation settings/stats/history, 0 erreur console
  - [ ] `python tests/audit-exports.py` — aucun export mort dans modules/*.js
  - [ ] `python tests/audit-css.py` — aucune classe CSS morte dans styles/*.css
- [ ] Tests device (opératif) : 20 cas manuels (voir §E)

## E. TESTS MANUELS DEVICE (20 cas)

| # | Test | Device |
|---|------|--------|
| 1-4 | Sprint 15s / Endurance 60s / Cadence max / Fun 30s | iOS + Android |
| 5-7 | Replay complet, partage vidéo, historique replay | iOS + Android |
| 8-10 | Import musique, mapping BPM en Rythmé | iOS + Android |
| 11-13 | Offline (mode avion), installation PWA, modèle local | device |
| 14-15 | Calibration : cible 5, minimum conditionnel 3, re-calibrer (actualisé 0.4.0) | device |
| 16-17 | Mode Magique (pack, déclencheurs) + Fun exagéré | device |
| 18-20 | Réduced motion, contraste, haptique + batterie | device |

---

## F. Procédure de version et de build (actualisée décembre 2026)

Source unique de version applicative : package.json. Le template HTML reçoit
la version et la balise meta application-version par le build. settings.js
lit cette balise ; ne pas y coder un numéro de version. Version de mesure et
version de signal de calibration restent distinctes de la version applicative.

- Modifier package.json uniquement si une nouvelle version applicative a été
  décidée. Pour un correctif de texte, ne pas changer de version de mesure.
- Modifier index.template.html, sw.template.js, les CSS sources et modules
  selon le besoin ; jamais éditer directement les fichiers générés.
- npm run build génère index.html, styles/app.css et sw.js ; hash du cache
  calculé à partir des sources et ressources. Ne pas bumper le cache à la main.
- npm run build:check vérifie l'identité des artefacts, puis npm run test:ci.
- python tests/_run_browser_ci.py --prefix /ori-challenge/ et
  python tests/_run_browser_ci.py --all (avec Playwright et Chromium).
  test-version.py fait partie du socle ; les runners fournissent ORI_BASE
  et un serveur local. XAMPP n'est pas requis pour ces commandes.

## G. Recette active des lots complémentaires

| Contrôle | Commande / document | État à vérifier sur le HEAD |
|---|---|---|
| Baseline reproductible | npm run test:ci + npm run test:mediapipe | À réexécuter |
| Chromium | _run_browser_ci.py --all + --prefix /ori-challenge/ | À réexécuter |
| Tests outils | tests/test-release-field-tools.py, tests/test-release-verification.py | Fixtures antérieures 8 + 15 cas |
| Vrai paquet | tools/package_release.py puis tools/verify_release.py | À exécuter sur commit propre |
| Navigation 3 moteurs × 2 chemins | tools/check_browser_compat.py | Six scénarios préparés, non exécutés en réel |
| Pédagogie | CALIBRATION-PEDAGOGY.md ; tests ciblés des 3 modes | À intégrer et tester |
| Diagnostic | Tests liste blanche, export, aucune requête externe | À développer |
| Concurrence | Deux pages même contexte ; stockage, purge et rétention | À reproduire et tester |
| Profilage | Scheduler, worker, cadence réelle, latence, fuites | À mesurer avant optimisation |
| Terrain | FIELD-VALIDATION.md ; vrais appareils, observations indépendantes | Non exécuté |
| Préproduction | RELEASE-CHECKLIST.md ; HTTPS/MIME/CSP et paquet | Non exécuté |

Les commandes détaillées, les limites et la procédure de retour au propriétaire
sont dans [LOCAL-AGENT-HANDOFF.md](LOCAL-AGENT-HANDOFF.md). Ne pas effacer les
preuves historiques et ne jamais comptabiliser un SKIP/NOT_RUN comme PASS.
