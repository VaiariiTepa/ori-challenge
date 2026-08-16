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
    // Version de la dernière pose reçue du worker. Incrémentée à chaque
    // update() réussi. Permet à un consommateur (detectWithWorker) de savoir
    // s'il a déjà consommé la pose courante, indépendamment des horodatages :
    // un résultat worker arrive structurellement après le tick qui l'a
    // demandé, donc comparer lastTimestamp < now est toujours vrai.
    this.version = 0;
    // Dernière version consommée par un appel get/peek avec tracking.
    this.consumedVersion = 0;
  }

  update(result, timestamp) {
    if (!result || !Array.isArray(result.landmarks) || !result.landmarks.length) return null;
    this.last = result;
    this.lastTimestamp = Number.isFinite(timestamp) ? timestamp : performance.now();
    this.version++;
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

  // Pose fraîche + indicateur cached déterminé par version, pas par timestamp.
  // Une pose est « fraîche pour consommation » si sa version est plus récente
  // que la dernière consommée. Marque la version comme consommée.
  peek(now) {
    const fresh = this.get(now);
    if (!fresh) {
      // Expiration : on aligne consumedVersion pour ne pas marquer la
      // prochaine pose arrivée comme déjà consommée.
      if (this.version !== this.consumedVersion) this.consumedVersion = this.version;
      return null;
    }
    const cached = this.version === this.consumedVersion;
    this.consumedVersion = this.version;
    return { result: fresh, cached };
  }

  markMiss() {
    // Le timestamp de la dernière pose reste inchangé volontairement.
    // L'expiration est pilotée par get(now), jamais par un frame manquant.
    return this.last;
  }

  clear() {
    this.last = null;
    this.lastTimestamp = -Infinity;
    this.version = 0;
    this.consumedVersion = 0;
  }
}

export default PoseState;
