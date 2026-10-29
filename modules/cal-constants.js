/* ============================================================
   ORI-CHALLENGE — CAL-CONSTANTS (MOD-17)
   Constantes de calibration et de run partagées par Challenge,
   Fun et Rythmé. Avant, chaque mode recopiait ses propres valeurs
   (avec des dérives) : une seule source désormais.
   Les seuils de pose (visibilité, angle, taille, lumière) vivent
   dans calibration.js (CAL_MIN_BODY_PX, isLightOk…).
   ============================================================ */

export const CAL = Object.freeze({
  VALID_MS: 400,            // fenêtre stable avant d'envoyer des échantillons au compteur (~10 frames @24 Hz)
  STILL_MS: 600,            // immobilité requise avant l'apprentissage (~15 frames)
  STILL_JUMP_MAX: 0.04,     // déplacement max du centre du corps (coord. normalisées) pour « immobile »
  HANDS_UP_MS: 800,         // mains levées tenues pour le départ mains libres (~20 frames)
  LIGHT_SAMPLE_MS: 500,     // échantillonnage de la lumière (2 Hz)
  LOW_LIGHT_WARNING_MS: 2000, // avertissement « lumière faible » après 2 s continues
  FULLBODY_STABLE_MS: 300,  // cadrage complet stable (~7 frames)
  FULLBODY_MISS_MS: 125,    // tolérance de perte du cadrage complet (~3 frames)
  TARGET_CYCLES: 5,         // cycles visés (finalisation immédiate)
  MIN_CYCLES: 3,            // cycles minimum pour finaliser
  EARLY_FINALIZE_MS: 9000,  // finalisation à 3 cycles après ce délai
  SUCCESS_DELAY_MS: 600,    // délai « Calibration réussie » → compte à rebours
  IRREGULAR_RETRY_MS: 1200, // délai avant de relancer une calibration irrégulière
  NO_MOVE_RETRY_MS: 1500    // délai avant de relancer après « Aucun mouvement détecté »
});

export const RUN = Object.freeze({
  MIN_VIS: 0.35,            // visibilité minimale pour compter en run
  PARTIAL_BODY_MS: 500,     // durée de visibilité insuffisante avant d'afficher « corps partiel »
  TIMER_WARNING_MS: 5000,   // timer orange sous 5 s
  TIMER_DANGER_MS: 3000     // timer rouge sous 3 s
});
