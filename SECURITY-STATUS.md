# SECURITY-STATUS — ORI-CHALLENGE

> Audit sécurité vérifié dans le code réel (2026-08-06, passe audit).

## Injection HTML / XSS
- **`eval`, `new Function`, `insertAdjacentHTML`, `outerHTML` : aucun** dans
  `modules/*` ni `index.html` (vérifié par recherche).
- **`innerHTML` restants (audités)** :
  - `main.js` : cartes mode + « Pour toi » — contenu **statique** (MODES,
    nombres de records) — sûr ;
  - `views.js` : statistiques — valeurs numériques + labels statiques — sûr ;
  - `packs.js` : `pack-item` (emojis/labels des packs = constantes) et
    `pack-burst-particle` via `cssText` (emojis = constantes) — sûr ;
  - `settings.js` : guide HTTPS statique — sûr ;
  - `history.js` : **corrigé (A-06)** — titre/sous-titre des sessions rendus
    via `textContent` (les données viennent de localStorage, potentiellement
    altéré) ; restent en innerHTML : icône de mode (ternaire d'énumération) et
    badge record (booléen) — sûrs.
- **Nom utilisateur** : rendu via canvas (`fillText`) sur la carte de partage —
  aucune injection possible.

## Imports audio utilisateur (corrigé A-03)
`validateAudioFile()` : taille ≤ 50 Mo, MIME audio (`mpeg/mp3/wav/ogg/webm/mp4/
x-m4a`), extension reconnue, fichier non vide, message d'erreur utilisateur
compréhensible. Décodage `decodeAudioData` enveloppé (catch → message).

## Données stockées corrompues
- `storage.js get()` : `try/catch` sur `JSON.parse` → fallback propre
  (clé absente, JSON invalide, null, mauvais type → valeur par défaut).
- `getSettings()` : fusion avec défauts + purge du réglage fantôme
  `durationRecord`.
- Calibration : `normalizeCalibration` (schemaVersion 2, migration ancien
  schéma), `calibrationValidForCamera` (revalidation au flip).
- Historique : schéma stable ; les champs manquants ont des valeurs par défaut.
- IndexedDB : `onupgradeneeded`/`onerror` gérés ; quota → catch + message
  honnête dans la purge ; `trimVideos(5)` avant d'écrire de nouvelles vidéos.

## CSP
- **Absence de CSP** : `index.html` n'a pas de meta CSP. Ajout conditionnel
  seulement après recensement complet (modules ESM + `blob:` pour replay +
  MediaPipe CDN + WASM + `data:` pour canvas.toBlob). Une CSP trop stricte
  casserait l'app. **Documenté — non bloquant pour la v1**, à poser en même
  temps que la localisation MediaPipe.

## Autres
- Aucun secret ni donnée personnelle dans les logs (les `console.warn` ne
  loguent pas de contenu utilisateur).
- Les blobs vidéo ne sont jamais injectés dans le DOM comme HTML.
- Permissions : refus caméra → `cameraError()` mappe `NotAllowedError /
  SecurityError / NotFoundError / NotReadableError / OverconstrainedError` en
  messages compréhensibles ; guidage HTTPS quand `!isSecureContext`.
- **Reste** : validation du *nombre* d'imports simultanés et de la *durée*
  audio (seule la taille est bornée) — P2.
