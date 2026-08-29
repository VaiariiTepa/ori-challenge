/* ============================================================
   ORI-CHALLENGE — GHOST / FANTÔME DE RECORD
   Générateur cinématique de silhouette fantôme néon calée sur la
   cadence et le score du record personnel pour un défi en direct.
   ============================================================ */

import { getRecord, defaultMetricKey, getSettings } from './storage.js';

class GhostEngine {
  constructor() {
    this.enabled = true;
    this.targetScore = 0;
    this.targetCadence = 2.5; // Cadence par défaut (tours/s)
    this.startAt = 0;
    this.duration = 15000;
    this.hasRecord = false;
  }

  /** Initialise le fantôme pour un run donné */
  init(mode, metricKey, durationMs) {
    const s = getSettings();
    this.enabled = s.ghostMode !== false;
    this.duration = durationMs || 15000;
    this.startAt = Date.now();

    // P0-01 : la métrique peak est une cadence instantanée (tours/s), pas un cumul — ne pas diviser par la durée
    const effectiveKey = metricKey || defaultMetricKey(mode);
    const rec = getRecord(mode, effectiveKey);
    if (rec > 0) {
      this.hasRecord = true;
      this.targetScore = rec;
      const isPeak = effectiveKey?.endsWith(':peak');
      this.targetCadence = isPeak ? Math.max(0.8, rec) : Math.max(0.8, rec / (this.duration / 1000));
    } else {
      // Première utilisation : pas encore de record → pas de fantôme (création du baseline)
      this.hasRecord = false;
      this.targetScore = 0;
      this.targetCadence = 0;
    }
  }

  /**
   * Calcule les repères anatomiques du fantôme et l'écart (delta) en direct
   * @param {number} elapsedSec - Temps écoulé en secondes
   * @param {number} currentScore - Score actuel du danseur
   * @param {Array} userLandmarks - Repères réels du danseur (pour ancrage)
   */
  update(elapsedSec, currentScore, userLandmarks = null) {
    if (!this.enabled || !this.hasRecord) return null;

    const ghostScore = Math.min(this.targetScore, this.targetCadence * elapsedSec);
    const delta = Math.round(currentScore - ghostScore);

    // Angle de rotation orbitale des hanches (Fa'arapu)
    const angle = elapsedSec * this.targetCadence * Math.PI * 2;
    const radiusX = 0.045; // Amplitude latérale
    const radiusY = 0.025; // Amplitude verticale

    // Si on a les landmarks du joueur, on ancre le fantôme à côté ou par-dessus
    let cx = 0.5;
    let cy = 0.55;
    let scale = 1.0;

    if (userLandmarks && userLandmarks[23] && userLandmarks[24]) {
      const lh = userLandmarks[23];
      const rh = userLandmarks[24];
      cx = (lh.x + rh.x) / 2;
      cy = (lh.y + rh.y) / 2;
    }

    const hipOffsetDx = Math.cos(angle) * radiusX;
    const hipOffsetDy = Math.sin(angle) * radiusY;

    // Synthèse d'un squelette complet (33 points MediaPipe)
    const ghostLm = new Array(33).fill(null);

    // Tête & Épaules (stables et gracieuses)
    ghostLm[0] = { x: cx, y: cy - 0.38, z: 0, visibility: 0.9 }; // Nez
    ghostLm[11] = { x: cx - 0.12, y: cy - 0.28, z: 0, visibility: 0.9 }; // Épaule G
    ghostLm[12] = { x: cx + 0.12, y: cy - 0.28, z: 0, visibility: 0.9 }; // Épaule D

    // Bras (gestuelle tahitienne haute et souple)
    ghostLm[13] = { x: cx - 0.22, y: cy - 0.24, z: 0, visibility: 0.9 }; // Coude G
    ghostLm[14] = { x: cx + 0.22, y: cy - 0.24, z: 0, visibility: 0.9 }; // Coude D
    ghostLm[15] = { x: cx - 0.26, y: cy - 0.32, z: 0, visibility: 0.9 }; // Poignet G
    ghostLm[16] = { x: cx + 0.26, y: cy - 0.32, z: 0, visibility: 0.9 }; // Poignet D

    // Hanches en rotation Fa'arapu
    ghostLm[23] = { x: cx - 0.08 + hipOffsetDx, y: cy + hipOffsetDy, z: 0, visibility: 0.95 }; // Hanche G
    ghostLm[24] = { x: cx + 0.08 + hipOffsetDx, y: cy - hipOffsetDy, z: 0, visibility: 0.95 }; // Hanche D

    // Genoux fléchis en opposition
    const kneeFlex = Math.sin(angle) * 0.015;
    ghostLm[25] = { x: cx - 0.07, y: cy + 0.20 + kneeFlex, z: 0, visibility: 0.9 }; // Genou G
    ghostLm[26] = { x: cx + 0.07, y: cy + 0.20 - kneeFlex, z: 0, visibility: 0.9 }; // Genou D

    // Chevilles ancrées au sol
    ghostLm[27] = { x: cx - 0.06, y: cy + 0.38, z: 0, visibility: 0.9 }; // Cheville G
    ghostLm[28] = { x: cx + 0.06, y: cy + 0.38, z: 0, visibility: 0.9 }; // Cheville D

    return {
      landmarks: ghostLm,
      delta,
      ghostScore: Math.round(ghostScore),
      targetCadence: this.targetCadence
    };
  }
}

export const ghost = new GhostEngine();
