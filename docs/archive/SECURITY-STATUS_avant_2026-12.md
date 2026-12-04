# SECURITY-STATUS — ORI-CHALLENGE

> Audit sécurité vérifié dans le code réel (2026-08-29, commit `a38c53b` — 14 défauts P0-P2 corrigés ; les 31 anomalies §8 `AUDIT-CAMERA-POSE.md` fermées par `e69b14e` le 2026-08-29 ; revue de logique appliquée `4fa838b` le 2026-08-31, aucune §8 réouverte ; passe précédente 2026-08-06).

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

## Purge stricte et confidentialité caméra (a38c53b — 2026-08-29)

- **Purge stricte** : `purgeAllData()` ne masque plus l'échec IDB. Avant `a38c53b`, `clearHistory()` était « best-effort » silencieux → UI « Données effacées » alors que des sessions restaient physiquement dans IndexedDB. Après `a38c53b` : `storage.js` distingue `_mirrorHistoryToDB()` strict vs `_mirrorHistoryToDBBestEffort()` ; `purgeAllData()` retourne `{ok, videosCleared, historyCleared}` (`ok = videosCleared && historyCleared`) et supprime aussi `KEYS.funTotal='fun_total_points'` (centralisé, fin de la survivance du cumul Fun) + `KEYS.calibration`/`calibrations`/`settings`/`onboarding`/`name` ; `settings.js` toaste 4 cas (`ok` → « Toutes tes données ont été effacées », sinon `!videosCleared`, `!historyCleared`, `!ok` partiel). `openDB()` retry (`_dbPromise=null` sur `.catch`) évite l'empoisonnement de session.
- **Miroir IDB + quota** : `_writeLSHistory()` retourne `bool` + `warn` + event `ori-storage-error:history-quota` ; `_rehydrateHistoryFromDB()` au boot et dans `ensureMigration()` réhydrate le LS depuis l'IDB si le LS est vide mais l'IDB peuplé (quota LS dépassé puis rechargement). Pas de perte silencieuse d'historique.
- **Non-fuite du flux caméra hors écran** : `video.js` `cameraGeneration` (incrémenté à chaque `closeCamera()` **avant** `stopStream()`) + garde `stale()` après CHAQUE `await` dans `openCamera()` (`getUserMedia` → `loadedmetadata` 1,5 s → `requestVideoFrameCallback`/`loadeddata` 1,2 s → `tuneExposure`). Si `stale()` : flux orphelin `stopStream()` immédiat + `detachTrackLifecycle()` + `stream=null` + `video.srcObject=null` + `cancelledOpen()` neutre (aucun état global muté, `flip()` → `undefined` sans effet). Test dédié `tests/test-camera-cancel.js`. Aucun voyant allumé hors écran, pas de fuite batterie/confidentialité. `closeCamera()` et `visibility-pause.js` restent les seuls points de fermeture.
- **Périmètre soldé (2026-08-29, `e69b14e`)** : la purge stricte et la non-fuite couvrent les 2 familles ci-dessus, et les 31 anomalies du §8 `AUDIT-CAMERA-POSE.md` sont **FERMÉES en code** — dont les sécurité-pertinentes `P0-15 frame-error deadlock` et `P0-21 Object URL revoke race`. La revue de logique du 2026-08-31 (`4fa838b`) n'en rouvre aucune. Reste la validation device (`?debug=camera`).

## CSP (§14 — **fermée** 2026-08-07)
- **Meta CSP posée dans `index.html`** (recensement exhaustif) :
  `default-src 'self'` ; `script-src 'self' 'wasm-unsafe-eval'` (modules ESM
  locaux + WASM MediaPipe vendored — pas d'eval/Function) ; `style-src 'self'
  https://fonts.googleapis.com` + `style-src-attr 'unsafe-inline'` (uniquement
  les ATTRIBUTS style — statiques d'index.html et cssText de packs.js ; le
  CSSOM `el.style.x = …` n'est pas soumis à la CSP) ; `font-src 'self' data:
  https://fonts.gstatic.com` ;
  `img-src 'self' data: blob:` ; `media-src 'self' blob:` (replays ObjectURL) ;
  `connect-src 'self'` (WASM + .task locaux) ; `worker-src 'self'` (sw.js) ;
  `manifest-src 'self'` ; `object-src 'none' base-uri 'self' form-action 'self'`.
- **Validée** : `test-back-full.py` 26/26 (2 runs RÉELS MediaPipe : WASM + .task
  chargés via connect-src 'self', replays blob: joués) + check-boot + version +
  audit-a11y 9/9 — **CONSOLE_ERRORS 0 partout** (une directive trop stricte
  produirait des violations en console et ferait échouer les E2E).
- Dépendance réseau de contenu : **aucune** depuis le 2026-08-15 (polices
  Archivo/JetBrains Mono vendored dans `assets/fonts/`, CSP reserrée à
  `'self'`). MediaPipe est vendored et la CSP est posée ; sa documentation
  indique néanmoins que ses APIs peuvent transmettre à Google des métriques
  techniques d'utilisation/performance. Cette télémétrie potentielle est
  distincte des images/vidéos, qui restent traitées localement par l'app.

## Headers HTTP de sécurité (ajoutés 2026-08-15, `.htaccess`)
- La CSP meta ne peut PAS porter `frame-ancestors` (ignoré par la spec dans
  une CSP meta) : un header `Content-Security-Policy: frame-ancestors 'none'`
  est désormais posé par Apache. Les deux CSP (meta + header) se cumulent
  par intersection — aucune régression possible sur les directives meta.
- Headers posés (via `mod_headers`, bloc `<IfModule>` : hébergeur sans le
  module = ignoré sans erreur 500) :
  - `X-Frame-Options: DENY` — anti-clickjacking legacy ;
  - `X-Content-Type-Options: nosniff` — pas de reniflage MIME ;
  - `Referrer-Policy: strict-origin-when-cross-origin` — vie privée ;
  - `Permissions-Policy: camera=(self), microphone=(), geolocation=(),
    payment=(), usb=()` — caméra réservée à l'app, le reste bloqué ;
  - `Strict-Transport-Security: max-age=31536000; includeSubDomains` —
    inerte en HTTP local, actif dès que le site est servi en HTTPS ;
  - `Cross-Origin-Opener-Policy: same-origin` — isolation du contexte.
- Vérifié sur Apache/XAMPP 2.4.58 (curl -I : les 7 headers sont servis).
- HSTS suppose un déploiement HTTPS à terme ; pas de `preload` (engagement
  irréversible prématuré).

## Métadonnées sociales (ajoutées 2026-08-15)
- `meta description` + Open Graph/Twitter dans `index.template.html`,
  image `assets/icons/og-image.png` (1200×630, générée, ~45 Ko).
- ⚠️ Au déploiement : passer `og:image`/`twitter:image` en URL absolue
  (les crawlers WhatsApp/Facebook ignorent les chemins relatifs) — cf.
  commentaire dans le template.

## Autres
- Aucun secret ni donnée personnelle dans les logs (les `console.warn` ne
  loguent pas de contenu utilisateur).
- Les blobs vidéo ne sont jamais injectés dans le DOM comme HTML.
- Permissions : refus caméra → `cameraError()` mappe `NotAllowedError /
  SecurityError / NotFoundError / NotReadableError / OverconstrainedError` en
  messages compréhensibles ; guidage HTTPS quand `!isSecureContext`.
- **Reste** : validation du *nombre* d'imports simultanés et de la *durée*
  audio (seule la taille est bornée) — P2.
- **Reste (device)** : lecteurs d'écran réels (VoiceOver/TalkBack/NVDA) et
  zoom natif tactile — la partie automatisable (axe-core + arbre AX) est
  couverte par audit-a11y.py, le protocole device reste dans AUDIT-CLOSURE.
