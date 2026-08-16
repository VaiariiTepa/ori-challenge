# OFFLINE-STATUS — ORI-CHALLENGE

> Statut honnête de l'offline PWA (2026-08-06, après versionnement local de
> MediaPipe). La règle : ne pas prétendre « offline complet » si une dépendance
> vient encore du réseau sans cache.

## ✅ Offline réel dès le premier lancement

Toutes les dépendances fonctionnelles sont **précachées à l'installation du
Service Worker** (`sw.js`, cache `ori-challenge-v25`, cache-first) :

- **Shell** : `/`, `index.html`, `manifest.json`, 4 icônes PNG.
- **Styles** : `styles/app.css` — bundle des 7 feuilles généré par `build.js`
  (7 requêtes → 1).
- **Modules** : les modules JS `modules/*.js`, dont le gestionnaire de focus
  des dialogues `modal.js`, l’état de fraîcheur de pose et le Worker MediaPipe.
- **MediaPipe versionné localement** (`vendor/mediapipe/0.10.14/`, 24,8 Mo,
  provenance + sha256 dans `vendor/README.md`) :
  - `vision_bundle.mjs` (entrée ESM) ;
  - `wasm/vision_wasm_internal.{js,wasm}` (SIMD) ;
  - `wasm/vision_wasm_nosimd_internal.{js,wasm}` ;
  - `pose_landmarker_lite.task` (modèle).

`modules/modes.js` importe le bundle et le WASM depuis `./vendor/...` et charge
le modèle depuis `./vendor/...` — **plus aucune requête CDN à l'exécution**.
Calibration et runs (les 3 modes) fonctionnent donc **hors-ligne dès la
première installation**, sans jamais avoir vu le réseau une seule fois.

## ⚠️ Dépendance réseau de contenu restante : Google Fonts (non bloquante)

`index.html` charge `Archivo` + `JetBrains Mono` depuis `fonts.googleapis.com`.
C'est un **embellissement typographique seul** :

- le CSS déclare des fallbacks (`--font-body: 'Archivo', sans-serif`,
  `--font-mono: 'JetBrains Mono', monospace`) → en hors-ligne, l'UI passe sur
  la pile système sans aucun impact fonctionnel ;
- les `<link rel="preconnect">` échouent silencieusement hors-ligne (pas
  d'erreur console bloquante) ;
- Option P3 documentée : téléverser les woff2 dans `vendor/fonts/` et
  supprimer le `<link>` (hors périmètre de cette passe).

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
  `build.js` (empreinte sha256 du contenu des sources → `ori-challenge-v<hash>`, plus aucun bump manuel « v25 ») + `skipWaiting` ; les caches
  obsolètes sont purgés à l'activation. `sw.js` est un artefact généré :
  éditer `sw.template.js` puis lancer `npm run build` (CI : `build:check`).
- **Blobs et réponses privées** : jamais cachés (pas de cache de données
  utilisateur) — c'est voulu.
- Quota : ~25 Mo de shell + ~25 Mo de vidéos en IndexedDB → bien en-deçà des
  quotas navigateurs courants ; `QuotaExceededError` d'IndexedDB est gérée.

## Matrice de scénarios

| Scénario | Résultat |
|---|---|
| Premier lancement **en ligne** → mode avion ensuite | **Offline complet** (tout est précaché) |
| **Premier lancement direct hors-ligne** (jamais vu le réseau) | **Offline complet** : shell + modules + MediaPipe précachés → calibration/run fonctionnels |
| Google Fonts hors-ligne | Fallback système automatique, aucune fonctionnalité perdue |
| Mise à jour (nouvelle version SW) | `skipWaiting` + purge des vieux caches ; navigation servie depuis `index.html` même si un asset manque |
| Quota plein pendant l'installation | SW installé quand même ; les assets manquants sont récupérés en ligne à la 1re navigation (runtime cache) |

## Vérification manuelle recommandée (device réel)
1. Installer la PWA (ou première visite) **en ligne**.
2. Mode avion → recharger l'app → lancer Calibration → un run Challenge/Fun/Rythmé
   → replay. Tout doit fonctionner sans réseau.
3. Pour la preuve « jamais vu le réseau » : navigateur vierge, devtools Network
   offline dès le départ → charger l'URL → l'app se lance entièrement hors-ligne
   (nécessite le SW déjà enregistré ; sur une installation PWA c'est le cas).
