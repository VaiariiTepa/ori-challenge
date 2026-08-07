/* ============================================================
   ORI-CHALLENGE — POSE-SCHEDULER (§6.1)
   Cadence d'inférence MediaPipe : UNE SEULE inférence active,
   cap réglable (défaut 24 Hz), rendu écran découplé (dernière
   pose), métriques p50/p95 + FPS + frames abandonnées + rejets.
   Testable sans DOM ni caméra (logique pure de temps).
   ============================================================ */

export const DEFAULT_TARGET_HZ = 24;
export const MIN_HZ = 20;
export const MAX_HZ = 30;

export class PoseScheduler {
  constructor({ targetHz = DEFAULT_TARGET_HZ } = {}) {
    this.setTargetHz(targetHz);
    this._lastInferenceT = -Infinity; // première inférence toujours autorisée (t=0)
    this.inferenceInFlight = false; // une seule inférence active à la fois
    this._last = [];           // échantillons {t, durMs} pour p50/p95 + fps
    this.rejectedSamples = 0;   // frames abandonnées (trop tôt / inférence en cours)
    this.lastPose = null;       // dernière pose valide (rendu découplé)
    this.lastPoseT = 0;
  }

  setTargetHz(hz) {
    this.targetHz = Math.max(MIN_HZ, Math.min(MAX_HZ, hz));
    this.minIntervalMs = 1000 / this.targetHz;
  }

  /**
   * Demande si on peut lancer une inférence maintenant. Side-effect : met à
   * jour l'état (inferenceInFlight) et le timestamp. Retourne true si on peut
   * lancer. Réinitialise inferenceInFlight via endInference().
   */
  canInfer(now) {
    if (this.inferenceInFlight) {
      this.rejectedSamples++;
      return false;
    }
    if (now - this._lastInferenceT < this.minIntervalMs) {
      this.rejectedSamples++;
      return false;
    }
    this._lastInferenceT = now;
    this.inferenceInFlight = true;
    return true;
  }

  endInference(now, { pose = null } = {}) {
    this.inferenceInFlight = false;
    if (pose !== null) {
      this.lastPoseT = now;
      this.lastPose = pose;
    }
  }

  /** Enregistre la durée d'une inférence (ms) pour les métriques. */
  recordDuration(t, durMs) {
    if (durMs <= 0) return;
    this._last.push({ t, durMs });
    // garde une fenêtre glissante de ~2s
    while (this._last.length && t - this._last[0].t > 2000) this._last.shift();
  }

  /** FPS inférence réel lissé sur la fenêtre. */
  inferFps(now) {
    const a = this._last;
    if (a.length < 2) return 0;
    return (a.length - 1) * 1000 / (a.at(-1).t - a[0].t);
  }

  /** Durées d'inférence p50 (médiane) et p95, en ms. */
  durationPercentiles() {
    const a = this._last;
    if (a.length === 0) return { p50: 0, p95: 0 };
    const sorted = a.map((x) => x.durMs).sort((x, y) => x - y);
    const p = (q) => sorted[Math.min(sorted.length - 1, Math.round(q * sorted.length - 0.5))];
    return { p50: p(0.5), p95: p(0.95) };
  }

  reset() {
    this._lastInferenceT = -Infinity;
    this.inferenceInFlight = false;
    this._last = [];
    this.rejectedSamples = 0;
    this.lastPose = null;
    this.lastPoseT = 0;
  }
}

export const scheduler = new PoseScheduler();
export default scheduler;