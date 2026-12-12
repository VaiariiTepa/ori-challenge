/* Contrat temporel commun aux mesures de mouvement.
   Le rendu peut réutiliser une pose ; le comptage utilise uniquement sa frame
   source et n'interpole jamais un déplacement pendant une perte de suivi. */

// Au-delà de 250 ms sans mesure (moins de 4 mesures/s), reprendre une base
// neuve. Une reprise ne permet pas de reconstituer le mouvement non observé.
export const MAX_TRACKING_GAP_MS = 250;

export function sampleTimestamp(result, fallback) {
  return Number.isFinite(result?.timestamp) ? result.timestamp : fallback;
}

export function hasTrackingGap(previous, current) {
  return Number.isFinite(previous)
    && (!Number.isFinite(current) || current <= previous || current - previous > MAX_TRACKING_GAP_MS);
}
