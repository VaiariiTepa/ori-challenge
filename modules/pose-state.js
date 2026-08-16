/* ============================================================
   ORI-CHALLENGE — POSE STATE
   Dernière pose fraîche pour découpler l'inférence du rendu.
   Une pose absente ne doit pas laisser le squelette précédent affiché
   indéfiniment : elle expire après maxAgeMs.
   ============================================================ */

export class PoseState {
  constructor({ maxAgeMs = 400 } = {}) {
    this.maxAgeMs = maxAgeMs;
    this.last = null;
    this.lastTimestamp = -Infinity;
  }

  update(result, timestamp) {
    if (!result || !Array.isArray(result.landmarks) || !result.landmarks.length) return null;
    this.last = result;
    this.lastTimestamp = Number.isFinite(timestamp) ? timestamp : performance.now();
    return result;
  }

  age(now) {
    if (!this.last) return Infinity;
    return Math.max(0, (Number.isFinite(now) ? now : performance.now()) - this.lastTimestamp);
  }

  get(now) {
    if (!this.last || this.age(now) > this.maxAgeMs) {
      if (this.last && this.age(now) > this.maxAgeMs) this.clear();
      return null;
    }
    return this.last;
  }

  markMiss() {
    // Le timestamp de la dernière pose reste inchangé volontairement.
    // L'expiration est pilotée par get(now), jamais par un frame manquant.
    return this.last;
  }

  clear() {
    this.last = null;
    this.lastTimestamp = -Infinity;
  }
}

export default PoseState;
