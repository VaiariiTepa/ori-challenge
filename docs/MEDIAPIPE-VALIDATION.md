# Validation MediaPipe — Ori-Challenge

## Objectif

Ce document est le point de référence pour les prochains agents et
contributeurs. Il distingue volontairement :

1. la **validation technique automatique**, exécutable sur le poste de
   développement ;
2. la **validation humaine sur appareil réel**, qui reste obligatoire et ne
   peut pas être remplacée par un test local.

## Validation technique automatique

Depuis la racine du projet :

```powershell
npm run test:mediapipe
```

Le test [tests/test-mediapipe-validation.js](../tests/test-mediapipe-validation.js)
vérifie :

- la version `1.0.1` dans `build.js`, `modes.js`, `pose-worker.js` et la
  documentation vendor ;
- la présence du bundle ESM, des deux variantes WASM et des modèles `lite` et
  `full` ;
- les SHA-256 documentés des assets vendor ;
- l'absence du dossier legacy `0.10.14` ;
- l'absence de CDN MediaPipe et de chemins legacy dans le runtime ;
- la présence des assets obligatoires dans le précache du service worker ;
- l'exclusion volontaire du modèle `full` du précache ;
- la cohérence des artefacts via `node build.js --check`.

Un résultat `PASS` signifie que l'intégration statique et offline est cohérente.
Il ne signifie pas que la caméra fonctionnera correctement sur tous les
appareils.

## Validation humaine obligatoire

Après un `PASS` technique, un humain doit encore tester l'application sur :

- iPhone avec Safari ;
- Android avec Chrome ;
- au moins un appareil peu performant si possible.

Avec `?debug=camera`, vérifier manuellement :

- autorisation et démarrage de la caméra ;
- cadrage portrait et zone visible ;
- taille du corps et stabilité des landmarks ;
- comportement en lumière normale et faible ;
- calibration ;
- comptage en Challenge, Rythmé et Fun ;
- absence de gel, chute de FPS ou dérive manifeste ;
- replay et fonctionnement hors-ligne après installation.

Cette étape est le seul moyen de valider les performances GPU, les permissions
réelles, les différences entre navigateurs mobiles et la qualité du comptage
pendant une danse. Aucun agent ni script local ne doit la déclarer validée sans
observation humaine.

## Lors d'une mise à jour MediaPipe

1. Mettre à jour la version vendor et les imports.
2. Mettre à jour les hashes dans `vendor/README.md` et le test automatique.
3. Exécuter `npm run test:mediapipe`.
4. Exécuter les tests projet pertinents.
5. Refaire la validation humaine sur iOS et Android.
6. Ne déclarer la mise à jour prête qu'après les deux verdicts :
   `PASS technique` + `VALIDÉ humain`.

## État de référence

- Runtime vendor actuel : MediaPipe Tasks Vision `1.0.1`.
- Validation technique : reproductible par `npm run test:mediapipe`.
- Validation humaine : à effectuer sur appareil réel ; elle n'est pas
  implicitement acquise par les tests automatisés.
