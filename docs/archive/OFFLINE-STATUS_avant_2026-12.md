# OFFLINE-STATUS — ORI-CHALLENGE

> Statut honnête de l'offline PWA — vérité du code courant.
> Checklist MediaPipe exécutable et distinction validation technique/humaine :
> voir [MEDIAPIPE-VALIDATION.md](./MEDIAPIPE-VALIDATION.md).
> Historique : 2026-08-06 versionnement local MediaPipe, 2026-08-15 polices vendored
> (zéro requête réseau de contenu), 2026-08-29 cache `v7f373bdd37` (57 assets, 29,3 Mo),
> 2026-08-29 cache `v287ae2dbcc` (e69b14e), 2026-08-31 cache `v5c95bb66ea` (`4fa838b`).
> Le hash de cache est généré par `build.js` et peut changer à chaque modification ;
> ne pas recopier une valeur historique comme référence opérationnelle.
> La règle : ne pas prétendre « offline complet » si une dépendance
> vient encore du réseau sans cache.

## ✅ Offline réel dès le premier lancement (état courant)

Toutes les dépendances fonctionnelles sont **précachées à l'installation du
Service Worker** (`sw.js`, nom de cache généré automatiquement par `build.js`,
57 assets, cache-first) :

- **Shell** : `/`, `index.html`, `manifest.json`, icônes PNG (180/192/512
  + maskable + og-image).
- **Styles** : `styles/app.css` — bundle des 7 feuilles généré par `build.js`
  (7 requêtes → 1).
- **Modules** : les modules JS `modules/*.js`, dont le gestionnaire de focus
  des dialogues `modal.js`, l’état de fraîcheur de pose et le Worker MediaPipe.
- **MediaPipe versionné localement** (`vendor/mediapipe/1.0.1/`, **29,3 Mo**
  précachés, provenance + sha256 dans `vendor/README.md`) :
  - `vision_bundle.mjs` (entrée ESM) ;
  - `wasm/vision_wasm_internal.{js,wasm}` (SIMD) ;
  - `wasm/vision_wasm_nosimd_internal.{js,wasm}` ;
  - `pose_landmarker_lite.task` (modèle par défaut).

  > **Migré le 2026-08-28** depuis 0.10.14 vers 1.0.1. L'API `PoseLandmarker`
  > est strictement identique entre les deux versions ; le modèle `lite`, lui,
  > n'a pas changé (sha256 identique). Le runtime legacy a été retiré après
  > validation des références.

- **Total au 2026-08-31 (`4fa838b`) : 57 assets** listés dans `sw.js` `SHELL` (`./` + `index.html` + `manifest.json` + `favicon.ico` + `styles/app.css` + 36 modules + 6 assets MediaPipe `lite` + 5 fonts + 5 icônes) — voir `sw.js:29-87`. Le modèle `full` n'en fait pas partie (à la demande).

### ⚠️ Exception : le modèle « Précis » n'est PAS précaché

Le modèle optionnel `pose_landmarker_full.task` (9,4 Mo) est volontairement
exclu du précache (voir `SHELL_EXCLUDE` dans `build.js`). Conséquence
**assumée** :

| Réglage | Premier lancement | Après activation |
|---|---|---|
| Équilibré (`lite`, **défaut**) | offline complet | offline complet |
| Précis (`full`) | **nécessite le réseau** pour télécharger le modèle une fois | offline complet (mis en cache au 1er chargement) |

Il est servi depuis **la même origine** (`vendor/mediapipe/1.0.1/`), jamais
depuis un CDN. L'offline strict reste donc garanti pour le réglage par défaut ;
un utilisateur qui active « Précis » hors-ligne devra attendre d'être en ligne
une première fois. Ce choix évite d'imposer ~9 Mo au premier lancement à tous
les utilisateurs.

`modules/modes.js` importe le bundle et le WASM depuis `./vendor/...` et charge
le modèle depuis `./vendor/...` — **plus aucune requête CDN à l'exécution**.
Calibration et runs (les 3 modes) fonctionnent donc **hors-ligne dès la
première installation**, sans jamais avoir vu le réseau une seule fois.

## ✅ Dépendance réseau de contenu : AUCUNE (polices vendored 2026-08-15)

`Archivo` (variable wdth/wght) et `JetBrains Mono` (variable 400-700) sont
désormais servies depuis **`assets/fonts/`** (4 woff2 latin + latin-ext,
~220 Ko, précachés dans le shell) — le `<link>` Google Fonts et les
`preconnect` ont été supprimés, la CSP ne référence plus
`fonts.googleapis.com`/`fonts.gstatic.com`.

- zéro requête réseau pour l'affichage, même au 1er lancement ;
- aucune IP transmise à Google pour les polices (vie privée) ;
- fallbacks conservés dans le CSS (`sans-serif`/`monospace`) si un woff2
  manquait (install tolérante).

MediaPipe est bien embarqué localement pour le traitement des images. Sa
documentation indique néanmoins que ses APIs peuvent transmettre des métriques
techniques d'utilisation/performance à Google. La CSP de l'app limite les
connexions web à l'origine, mais cette directive ne constitue pas à elle seule
une garantie d'absence de télémétrie du fournisseur.

## Détails d'implémentation

- **Install tolérante** : chaque asset est précaché indépendamment
  (`Promise.allSettled`). Un échec isolé (quota, 404) **ne bloque pas**
  l'installation du SW ; le runtime cache de rattrapage (fetch handler) couvre
  les manques à la première navigation en ligne.
- **Mise à jour** : version de cache **calculée automatiquement** par
  `build.js` (empreinte sha256 du contenu des sources → `ori-challenge-v<hash>`,
  plus aucun bump manuel) + `skipWaiting` ; les caches obsolètes sont purgés
  à l'activation. `sw.js` est un artefact généré :
  éditer `sw.template.js` puis lancer `npm run build` (CI : `build:check`).
- **Blobs et réponses privées** : jamais cachés (pas de cache de données
  utilisateur) — c'est voulu.
- Quota : **29,3 Mo** de shell précachés (6 assets MediaPipe `lite` + fonts + modules + styles) + **9,4 Mo** si le modèle « Précis » (`pose_landmarker_full.task`) est activé à la demande (mis en cache au 1er chargement, jamais précaché — voir `SHELL_EXCLUDE` dans `build.js`) et ~25 Mo de vidéos en IndexedDB → bien en-deçà des quotas navigateurs courants ; `QuotaExceededError` d'IndexedDB est gérée.

## Matrice de scénarios

| Scénario | Résultat |
|---|---|
| Premier lancement **en ligne** → mode avion ensuite | **Offline complet** (tout est précaché) |
| **Premier lancement direct hors-ligne** (jamais vu le réseau) | **Offline complet** en réglage « Équilibré » : shell + modules + MediaPipe précachés → calibration/run fonctionnels. En réglage « Précis », le modèle `full` n'est pas encore en cache : il faudra le réseau une première fois. |
| Polices hors-ligne | Woff2 locaux précachés (identiques en ligne/offline) |
| Mise à jour (nouvelle version SW) | `skipWaiting` + purge des vieux caches ; navigation servie depuis `index.html` même si un asset manque |
| Quota plein pendant l'installation | SW installé quand même ; les assets manquants sont récupérés en ligne à la 1re navigation (runtime cache) |

## Vérification manuelle recommandée (device réel)
1. Installer la PWA (ou première visite) **en ligne**.
2. Mode avion → recharger l'app → lancer Calibration → un run Challenge/Fun/Rythmé
   → replay. Tout doit fonctionner sans réseau.
3. Pour la preuve « jamais vu le réseau » : navigateur vierge, devtools Network
   offline dès le départ → charger l'URL → l'app se lance entièrement hors-ligne
   (nécessite le SW déjà enregistré ; sur une installation PWA c'est le cas).
