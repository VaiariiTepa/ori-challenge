# Diagnostic technique exportable (L8)

Réglages › Application › **Diagnostic technique** (replié par défaut).
L'utilisateur prépare le diagnostic, voit l'aperçu complet, puis choisit de
le copier ou de l'enregistrer en `.json` sur son appareil. Rien n'est envoyé,
rien n'est stocké, aucun timer n'est ajouté et la caméra n'est jamais demandée
pour produire ce fichier.

Code : `modules/diagnostic.js` (fonction pure, liste blanche) et
`modules/diagnostic-collect.js` (lecture de l'état existant de la caméra,
du moteur et du service worker). Pas de second moteur de diagnostic :
l'overlay `?debug=camera` reste l'outil de développement.

## Schéma `ori-diagnostic` v1

Énumérations fermées, nombres bornés et arrondis, booléens. Toute valeur
absente, invalide, non finie ou hors bornes vaut `null`, jamais un succès
inventé. Aucun champ texte libre.

Exclu par construction : images, vidéo, audio, landmarks, historique,
scores, nom, calibration, `deviceId`/`groupId`, libellé de caméra, user
agent, URL et paramètres, contenu du stockage, journaux, date et heure.
Il s'agit de minimisation, pas d'anonymat absolu : des capacités techniques
combinées restent des informations sur l'appareil.

Exemple **strictement fictif** :

```json
{
  "schema": "ori-diagnostic",
  "schemaVersion": 1,
  "appVersion": "0.4.0",
  "camera": {
    "active": true, "facing": "user", "fit": "cover", "orientation": "portrait",
    "width": 720, "height": 1280, "frameRate": 30, "resizeMode": "crop-and-scale",
    "visibleHeightPct": 88, "lightLow": false
  },
  "model": { "requested": "lite", "loaded": "lite" },
  "engine": {
    "backend": "worker", "targetHz": 24, "inferenceHz": 23.6,
    "inferenceMsP50": 21, "inferenceMsP95": 37, "throttled": false,
    "poseAgeMs": 42, "rejectedFrames": 118,
    "counterRejects": { "amplitude": 3, "interval": 1 }
  },
  "environment": {
    "secureContext": true, "serviceWorkerControlled": true,
    "offlineShellReady": true, "offlineFullModelReady": false,
    "standalone": false, "reducedMotion": false
  }
}
```

Depuis Réglages, aucune session n'est en cours : `camera.active` vaut
normalement `false` et les mesures du moteur reflètent la dernière session
de l'onglet (ou `null` s'il n'y en a pas eu).

## Tests

- `tests/test-diagnostic.js` : structure de clés exacte quelle que soit
  l'entrée, NaN/Infinity, types inattendus, bornes, sentinelles privées.
- `tests/test-diagnostic-export.py` : action réelle au clavier, JSON valide,
  copie et fichier identiques à l'aperçu, données fictives sentinelles
  absentes, aucune requête hors origine, `getUserMedia` jamais appelé.
