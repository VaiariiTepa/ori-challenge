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

/* Textes pédagogiques de calibration (docs/CALIBRATION-PEDAGOGY.md).
   Les nombres sont dérivés de TARGET_CYCLES/MIN_CYCLES pour ne pas
   dupliquer les seuils du moteur. Aucun seuil n'est modifié ici. */
export function calibrationGuideSteps() {
  return [
    'Pose ton téléphone de façon stable. Choisis un espace dégagé et ajuste le recul pour voir ta tête et tes pieds.',
    'Oriente-toi face à la caméra, avec une lumière régulière. Suis les indications si tu dois avancer ou reculer.',
    'Reste immobile un instant, jusqu’au signal qui t’invite à commencer.',
    `Fais des fa’arapu naturels et réguliers, à une vitesse confortable. Vise ${CAL.TARGET_CYCLES} cycles et attends « Calibration réussie ».`
  ];
}

export function calibrationGuideNote() {
  return `Un cycle correspond ici à un tour complet estimé par le compteur. ${CAL.MIN_CYCLES} cycles peuvent suffire selon la stabilité du signal ; la calibration définit un repère pour cet appareil et ne juge pas ta danse.`;
}

export const CAL_STATUS = Object.freeze({
  wait: 'Préparation de la caméra et de l’analyse. Attends le signal avant de commencer.',
  framing: 'Ajuste ta position pour voir ta tête, tes hanches et tes pieds dans le cadre.',
  tooSmall: 'Rapproche-toi un peu, tout en gardant ton corps entier dans le cadre.',
  angle: 'Place-toi davantage face à la caméra.',
  light: 'Éclaire ton corps de façon régulière et évite une fenêtre lumineuse derrière toi.',
  unstable: 'Reste immobile un instant : on prépare ton repère de mouvement.',
  irregular: 'Le signal n’est pas assez régulier. Recommence tranquillement avec des mouvements naturels.',
  noCycle: 'Aucun cycle exploitable détecté. Vérifie le cadrage et la lumière, puis réessaie sans forcer.',
  success: 'Calibration réussie ! Prépare-toi au départ.',
  handsUpNeedsCalibration: 'Si tu as déjà une calibration valide, tu peux lever les mains pour partir. Sinon, suis d’abord les étapes de calibration.'
});

export function calibrationStartMessage(handsHint = '') {
  return `C’est parti ! Vise ${CAL.TARGET_CYCLES} fa’arapu réguliers et confortables${handsHint}.`;
}

export const RUN = Object.freeze({
  MIN_VIS: 0.35,            // visibilité minimale pour compter en run
  PARTIAL_BODY_MS: 500,     // durée de visibilité insuffisante avant d'afficher « corps partiel »
  TIMER_WARNING_MS: 5000,   // timer orange sous 5 s
  TIMER_DANGER_MS: 3000     // timer rouge sous 3 s
});
