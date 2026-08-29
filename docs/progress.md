Original prompt: Implémenter le plan complet de corrections et améliorations Ori Challenge, en laissant la partie HTTP/serveur inchangée.

> ---
> ⚠️ **DOCUMENT D'ARCHIVE** — instantané historique, conservé pour la traçabilité.
> Il décrit l'état du projet **à la date indiquée ci-dessous**, pas l'état actuel.
> Plusieurs points ont évolué depuis ; **ne pas s'en servir pour décider d'un
> travail à faire**. Références à jour :
> - `docs/AUDIT-CAMERA-POSE.md` — audit caméra / pose, correctifs appliqués
> - `vendor/README.md` — version MediaPipe courante et procédure de mise à jour
> - `docs/OFFLINE-STATUS.md` — statut offline réel
> - `.workbuddy-ai/memory/MEMORY.md` — point d'entrée pour les agents
>
> En particulier : MediaPipe est passé en **1.0.1** le 2026-08-28 (cet archive
> peut encore mentionner 0.10.14), et le cache du service worker est calculé
> automatiquement par `build.js` (plus de « v25 » manuel).
> ---


## Suivi d’implémentation

- [x] Responsive caméra, indicateur live, messages et favicon
- [x] ObjectURL, IndexedDB, purge et timers des packs
- [x] UX historique/statistiques, installation PWA, import audio et arrière-plan
- [x] Accessibilité et tests de régression
- [x] Documentation, cache Service Worker et validation finale

## Notes

- `.htaccess` : headers de sécurité ajoutés le 2026-08-15 (frame-ancestors,
  X-Frame-Options, nosniff, Referrer-Policy, Permissions-Policy, HSTS, COOP)
  à la demande du propriétaire — la note précédente (« ne pas modifier »)
  venait du périmètre de la session de fix d'origine, pas d'une décision produit.
- Métadonnées sociales (description + Open Graph/Twitter, image 1200×630)
  ajoutées dans `index.template.html` le 2026-08-15 ; og:image devra passer
  en URL absolue au déploiement (cf. commentaire dans le template).
- Préserver les sessions, vidéos, calibrations et le schéma IndexedDB existants.

## Validation finale

- `npm test` : terminé avec succès, code de sortie nul.
- E2E principal : 26/26, Fun/Rythmé : 6/6, FPS : 4/4, caméra portrait : 2/2,
  résilience caméra : 3/3.
- A11Y : audit global 9/9 et overlays 8/8.
- Responsive caméra : 25/25, hors-ligne : OK, fuites : 12/12, performance : PASS.
- Cache Service Worker : **auto** (build.js → `ori-challenge-v<hash>`),
  plus de bump manuel v25 ; SHELL auto-découverte (32 modules + bundle CSS).

## Correctif orientation caméra

- [x] Demande de plein écran au lancement caméra quand le navigateur l'autorise
- [x] Verrouillage portrait renforcé après ouverture et sur les retournements
- [x] Sortie propre du plein écran à la fermeture de la caméra
- [x] Cadre caméra portrait mobile 9:16 centré sur PC et plein écran sur mobile
- [x] Vidéo et overlays alignés sur le ratio réel : `cover` en portrait naturel,
  `contain` pour une source paysage afin d'éviter le zoom artificiel
- [x] Test de régression `tests/test-camera-portrait.py` (2/2)
- Note : Safari iOS en onglet peut refuser le verrouillage natif ; le garde-fou
  portrait CSS bloque alors l'interface en paysage et demande de retourner le
  téléphone. Le manifest PWA reste configuré en `orientation: portrait`.

## Correctif calibration et analyse vidéo — 2026-08-15

- [x] Contraintes caméra progressives : ratio 9:16, `resizeMode: crop-and-scale`,
  repli compatible et conservation stricte du `deviceId` choisi.
- [x] Transform unique aperçu / squelette / replay selon le ratio réel de la
  piste caméra.
- [x] MediaPipe déplacé dans un Worker quand le navigateur le permet ; repli
  automatique sur le thread principal si Worker ou `createImageBitmap` manque.
- [x] Une seule image en analyse à la fois, poses périmées masquées après 400 ms,
  reset du Worker et de l'état de pose à la fermeture caméra.
- [x] Overlay vidé quand la pose disparaît : aucun ancien squelette ne reste
  figé à l'écran.
- [x] Calibration renforcée dans les trois modes : visibilité, cadrage, angle,
  stabilité initiale, puis 3 à 5 mouvements ; médiane/MAD et rejet des outliers
  avant sauvegarde.
- [x] Cache Service Worker augmenté en `ori-challenge-v25` et nouveaux modules
  Worker précachés pour conserver le fonctionnement hors ligne.

### Validation ciblée

- `npm run test:unit` : OK.
- `npm run lint:modules` : OK.
- `tests/test-camera-portrait.py` : 2/2 OK, contraintes portrait vérifiées.
- `tests/test-camera-resilience.py` : 3/3 OK.
- `tests/test-fun-rythme-e2e.py` : 6/6 OK.
- `npm test` après ajout du Worker et du cache v25 : code de sortie 0.

Le verrouillage d'orientation natif reste dépendant des permissions du navigateur
(notamment Safari en onglet). Le cadre applicatif reste portrait dans tous les
cas ; une source caméra paysage est affichée sans agrandissement forcé.

### Référence MediaPipe et limite connue

Le fonctionnement suit la documentation officielle Pose Landmarker : les
landmarks image normalisés et les world landmarks sont exploités, et l’inférence
vidéo est exécutée dans un Worker lorsque le navigateur le permet car
`detectForVideo()` est synchrone. MediaPipe fournit les landmarks et leurs scores,
mais ne définit pas une calibration fa’arapu prête à l’emploi : la stabilité,
les mouvements, la médiane et le rejet des outliers sont donc une couche métier
Ori Challenge. La validation finale de précision reste à réaliser sur iPhone
Safari et Android Chrome avec plusieurs distances, lumières et caméras.

## 2026-08-16 — Tapa gravé + palettes

- [x] Direction tactile « tapa gravé » : boutons/cartes/pills/nav sculptés (enfoncement 2-3px, bande d'épaisseur 3px, motif gravé CTA), haptique 8ms au pointerdown, grain de fond 4%.
- [x] 4 palettes (Hibiscus/Moana/'Afi/Fetia) : tokens [data-palette] sombre+clair, 43 usages rose migrés vers color-mix, sélecteur Réglages→Apparence, persistance + assainissement storage.
- [x] Tests : audit-a11y A5b (contrastes par palette), test-settings-effects 16/16 (palettes), seed-once du localStorage.
