# axe-core (vendored pour les tests)

Version : **4.10.2** (Deque Systems, licence MPL-2.0)
Source : `https://cdnjs.cloudflare.com/ajax/libs/axe-core/4.10.2/axe.min.js`

- Taille : 553 Ko (minifié, non gzippé)
- SHA-256 : `b511cd9dec01c76f4b2ad1723b66b6db37d4c2eb4ed199076e1829d9ee7b75e3`
- Usage : `tests/audit-a11y.py` volet C — injecté par `page.evaluate()`
  (CDP), donc **non soumis à la CSP** `script-src 'self'` de l'app. Il ne
  fait pas partie du runtime PWA (aucune balise dans index.html, aucun
  cache SW) : c'est un outil d'audit de test uniquement.

Mise à jour : télécharger la nouvelle version, remplacer `axe.min.js` et
mettre à jour ce README (version + sha256) — cohérent avec la politique
de versionnement offline de `vendor/mediapipe/`.
