/* ============================================================
   ORI-CHALLENGE — POSE-SHARE
   Canal de partage des derniers landmarks entre les modules
   de session (challenge, fun, rythme) et le module magic.
   Remplace window.__lastLm : même sémantique, zéro global.
   ============================================================ */

/** Derniers landmarks normalisés de la caméra (PoseLandmarker). */
const shared = {
  lm: null   // landmarks[] | null
};

/** Met à jour les landmarks partagés. */
function setSharedLm(landmarks) {
  shared.lm = landmarks || null;
}

/** Retourne les derniers landmarks connus, ou null. */
function getSharedLm() {
  return shared.lm;
}

/** Réinitialise à la fin d'une session. */
function clearSharedLm() {
  shared.lm = null;
}

export { setSharedLm, getSharedLm, clearSharedLm };
