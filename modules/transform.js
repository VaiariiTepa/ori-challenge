/* ============================================================
   ORI-CHALLENGE — TRANSFORM (source unique de vérité)
   Cause P0.A : les landmarks MediaPipe sont normalisés dans le
   repère de l'image source. On projette via UN transfo partagé
   par la vidéo, le squelette, les ancres magiques et l'écriture.

   computeVideoTransform({ sourceWidth, sourceHeight, boxWidth,
     boxHeight, fit, mirrored }) → { scale, drawWidth, drawHeight,
     offsetX, offsetY, mirrored }
   - fit 'contain' : scale = min(box/source) — corps entier visible
   - fit 'cover'   : scale = max(box/source) — remplit la surface
   mapLandmark(landmark, transform) → { x, y } (+ miroir)
   ============================================================ */

export const FIT = { CONTAIN: 'contain', COVER: 'cover' };

export function computeVideoTransform({
  sourceWidth, sourceHeight,
  boxWidth, boxHeight,
  fit = FIT.CONTAIN,
  mirrored = false
}) {
  if (!(sourceWidth > 0) || !(sourceHeight > 0) || !(boxWidth > 0) || !(boxHeight > 0)) {
    return { scale: 0, drawWidth: 0, drawHeight: 0, offsetX: 0, offsetY: 0, mirrored };
  }
  const sw = sourceWidth, sh = sourceHeight;
  const bw = boxWidth, bh = boxHeight;
  const scale = fit === FIT.COVER
    ? Math.max(bw / sw, bh / sh)
    : Math.min(bw / sw, bh / sh);
  const drawWidth = sw * scale;
  const drawHeight = sh * scale;
  const offsetX = (bw - drawWidth) / 2;
  const offsetY = (bh - drawHeight) / 2;
  return { scale, drawWidth, drawHeight, offsetX, offsetY, mirrored };
}

export function mapLandmark(landmark, transform) {
  const sx = landmark?.x ?? 0.5;
  const sy = landmark?.y ?? 0.5;
  let x = transform.offsetX + sx * transform.drawWidth;
  const y = transform.offsetY + sy * transform.drawHeight;
  if (transform.mirrored) {
    // miroir horizontal : le repère se retourne autour du centre de la surface
    x = (transform.boxWidth || (transform.offsetX * 2 + transform.drawWidth)) - x;
  }
  return { x, y };
}

/**
 * Transform direct utile quand on connaît déjà un canvas CSS (box = dimensions CSS
 * en px logiques) — évite de refaire les calculs par appel.
 */
export function landmarkToSurface(lmPoint, surface, fit = FIT.CONTAIN, mirrored = false) {
  const transform = computeVideoTransform({
    sourceWidth: surface.sourceWidth,
    sourceHeight: surface.sourceHeight,
    boxWidth: surface.boxWidth,
    boxHeight: surface.boxHeight,
    fit,
    mirrored
  });
  return mapLandmark(lmPoint, transform);
}

export default {
  FIT,
  computeVideoTransform,
  mapLandmark,
  landmarkToSurface
};