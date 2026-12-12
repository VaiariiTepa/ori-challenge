/* ============================================================
   ORI-CHALLENGE — POSE-SCHEDULER (§6.1)
   Cadence d'inférence MediaPipe : UNE SEULE inférence active,
   débit moyen réglable (défaut 24 Hz), rendu écran découplé (dernière
   pose), métriques p50/p95 + FPS + frames abandonnées + rejets.
   ÉTAPE 4 : Régulateur thermique dynamique — abaisse le cap si
   l'inférence dépasse 45ms en moyenne, remonte si < 30ms sur 2s.
   Testable sans DOM ni caméra (logique pure de temps).
   ============================================================ */

export const DEFAULT_TARGET_HZ = 24;
export const MIN_HZ = 12;   // plancher thermique (au lieu de 20)
export const MAX_HZ = 30;
export const THERMAL_LOW_HZ = 15;      // cap baissé en surchauffe
export const THERMAL_RECOVERY_HZ = 24; // cap normal restauré
export const THROTTLE_THRESHOLD_MS = 45;  // moyen pour déclencher throttle
export const RECOVERY_THRESHOLD_MS = 30;  // moyen pour restaurer
const THROTTLE_WINDOW = 60;  // fenêtre glissante (~2s à 30fps)

export class PoseScheduler {
  constructor({ targetHz = DEFAULT_TARGET_HZ } = {}) {
    this.setTargetHz(targetHz);
    this._lastInferenceT = -Infinity;
    this._nextInferenceT = -Infinity;
    this.inferenceInFlight = false;
    this._last = [];
    this.rejectedSamples = 0;
    this._durationsHistory = []; // ÉTAPE 4 : historique pour régulateur thermique
    this._thermalThrottled = false; // état courant du throttle
    this._thermalLog = []; // log des changements de cap (diagnostic)
    // P2-09 : instant où la moyenne est passée sous RECOVERY_THRESHOLD_MS.
    // Permet un restore en temps (t - firstLowTs > 2000) au lieu d'un comptage
    // d'échantillons fragile aux variations de Hz.
    this._thermalLowSince = null; // firstLowTs, null si pas en phase de recovery potentielle
  }

  setTargetHz(hz) {
    this.targetHz = Math.max(MIN_HZ, Math.min(MAX_HZ, Number.isFinite(hz) ? hz : DEFAULT_TARGET_HZ));
    this.minIntervalMs = 1000 / this.targetHz;
    if (Number.isFinite(this._lastInferenceT)) this._nextInferenceT = this._lastInferenceT + this.minIntervalMs;
  }

  canInfer(now) {
    if (!Number.isFinite(now)) return false;
    if (this.inferenceInFlight) {
      this.rejectedSamples++;
      return false;
    }
    // La cible est un débit MOYEN, pas un espacement minimal entre frames :
    // à 30 fps, 24 analyses/s alternent des intervalles de 33,3 et 66,7 ms.
    // Une échéance dépassée est sautée, jamais rattrapée en rafale.
    // Conserver le reliquat de temps : sur une vidéo 30 fps, repartir de
    // chaque frame acceptée abaissait la cible 24 Hz à exactement 15 Hz.
    // Tolérance sub-milliseconde pour les timestamps 24 Hz arrondis.
    if (now + 0.001 < this._nextInferenceT) {
      this.rejectedSamples++;
      return false;
    }
    this._lastInferenceT = now;
    if (!Number.isFinite(this._nextInferenceT)) {
      this._nextInferenceT = now + this.minIntervalMs;
    } else {
      const steps = Math.max(1, Math.floor((now - this._nextInferenceT + 0.001) / this.minIntervalMs) + 1);
      this._nextInferenceT += steps * this.minIntervalMs;
    }
    this.inferenceInFlight = true;
    return true;
  }

  /**
   * Libère le verrou d'inférence. CAM-19 : l'ancien second paramètre
   * { pose } alimentait lastPose/lastPoseT, que personne ne lisait (la
   * dernière pose vit dans PoseState) : supprimés. Un argument supplémentaire
   * reste toléré et ignoré.
   */
  endInference() {
    this.inferenceInFlight = false;
  }

  recordDuration(t, durMs) {
    if (durMs <= 0) return;
    this._last.push({ t, durMs });
    while (this._last.length && t - this._last[0].t > 2000) this._last.shift();
    // ÉTAPE 4 : mettre à jour l'historique thermique et ajuster le cap
    this._updateThermalState(t, durMs);
  }

  /**
   * Régulateur thermique dynamique (ÉTAPE 4) :
   * - Moyenne glissante sur THROTTLE_WINDOW échantillons.
   * - Si > THROTTLE_THRESHOLD_MS → baisse à THERMAL_LOW_HZ.
   * - Si < RECOVERY_THRESHOLD_MS sur 2s → restaure THERMAL_RECOVERY_HZ.
   * - Log exposé via getThermalState() pour diagnostic.
   */
  _updateThermalState(t, durMs) {
    this._durationsHistory.push(durMs);
    if (this._durationsHistory.length > THROTTLE_WINDOW) {
      this._durationsHistory.shift();
    }
    if (this._durationsHistory.length < 10) return; // pas assez d'échantillons

    const avg = this._durationsHistory.reduce((s, x) => s + x, 0) / this._durationsHistory.length;

    if (!this._thermalThrottled && avg > THROTTLE_THRESHOLD_MS) {
      const prevHz = this.targetHz;
      this._thermalThrottled = true;
      this.setTargetHz(THERMAL_LOW_HZ);
      this._thermalLog.push({ t, action: 'throttle', from: prevHz, to: THERMAL_LOW_HZ, avgMs: Math.round(avg) });
      if (this._thermalLog.length > 20) this._thermalLog.shift();
      // Réarme le timer de restore : on vient de throttler, pas de recovery avant 2s stables
      this._thermalLowSince = null;
    } else if (this._thermalThrottled && avg < RECOVERY_THRESHOLD_MS) {
      // P2-09 : restore en temps — la moyenne doit rester basse pendant 2000 ms.
      // Remplace le comptage `recent.length >= 30` fragile (dépend du Hz effectif
      // et de la taille de fenêtre) par une mesure temporelle `t - firstLowTs > 2000`.
      if (this._thermalLowSince == null) this._thermalLowSince = t;
      if (t - this._thermalLowSince > 2000) {
        const prevHz = this.targetHz;
        this._thermalThrottled = false;
        this.setTargetHz(THERMAL_RECOVERY_HZ);
        this._thermalLog.push({ t, action: 'restore', from: prevHz, to: THERMAL_RECOVERY_HZ, avgMs: Math.round(avg) });
        if (this._thermalLog.length > 20) this._thermalLog.shift();
        this._thermalLowSince = null;
      }
    } else if (this._thermalThrottled) {
      // Moyenne repassée au-dessus du seuil de recovery → on réarme le délai
      this._thermalLowSince = null;
    } else {
      this._thermalLowSince = null;
    }
  }

  /** Expose l'état du régulateur thermique pour diagnostic/métriques. */
  getThermalState() {
    const avg = this._durationsHistory.length > 0
      ? this._durationsHistory.reduce((s, x) => s + x, 0) / this._durationsHistory.length
      : 0;
    return {
      throttled: this._thermalThrottled,
      targetHz: this.targetHz,
      avgInferenceMs: Math.round(avg),
      log: this._thermalLog.slice(-5)
    };
  }

  inferFps(now) {
    while (this._last.length && Number.isFinite(now) && now - this._last[0].t > 2000) this._last.shift();
    const a = this._last;
    if (a.length < 2) return 0;
    return (a.length - 1) * 1000 / (a.at(-1).t - a[0].t);
  }

  /** L8 : nombre d'analyses récentes (fenêtre de 2 s) ; 0 = pas de mesure. */
  sampleCount() {
    return this._last.length;
  }

  durationPercentiles() {
    const a = this._last;
    if (a.length === 0) return { p50: 0, p95: 0 };
    const sorted = a.map((x) => x.durMs).sort((x, y) => x - y);
    const p = (q) => sorted[Math.min(sorted.length - 1, Math.round(q * sorted.length - 0.5))];
    return { p50: p(0.5), p95: p(0.95) };
  }

  reset() {
    this.setTargetHz(DEFAULT_TARGET_HZ);
    this._lastInferenceT = -Infinity;
    this._nextInferenceT = -Infinity;
    this.inferenceInFlight = false;
    this._last = [];
    this.rejectedSamples = 0;
    this._durationsHistory = [];
    this._thermalThrottled = false;
    this._thermalLog = [];
    this._thermalLowSince = null;
  }
}

export const scheduler = new PoseScheduler();
export default scheduler;
