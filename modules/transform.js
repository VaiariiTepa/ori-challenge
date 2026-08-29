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

/**
 * Rectangle de l'image SOURCE réellement montré à l'écran, en coordonnées
 * normalisées 0..1. C'est le seul repère qui doit piloter les DÉCISIONS
 * (cadrage, lumière) : c'est la zone que l'utilisateur voit et peut corriger.
 *
 * Le repère source entier ne sert qu'à l'inférence — MediaPipe reçoit la
 * frame complète, y compris les bandes rognées par `object-fit: cover`.
 * Confondre les deux est la cause C1 de l'audit docs/AUDIT-CAMERA-POSE.md :
 * l'application évaluait une zone que l'utilisateur ne voyait pas, et le
 * guidage (« recule-toi ») ne correspondait à rien de perceptible.
 *
 * Retourne { x0, y0, x1, y1, croppedX, croppedY, transform }, ou null si la
 * géométrie est inconnue (l'appelant raisonnera alors sur la source entière).
 */
export function visibleSourceRect({
  sourceWidth, sourceHeight, boxWidth, boxHeight, fit = FIT.CONTAIN
}) {
  const transform = computeVideoTransform({
    sourceWidth, sourceHeight, boxWidth, boxHeight, fit
  });
  if (!(transform.scale > 0)) return null;

  // Fraction de la source qui tient dans la boîte, en unités de la source.
  const spanX = boxWidth / transform.drawWidth;
  const spanY = boxHeight / transform.drawHeight;

  const x0 = Math.max(0, -transform.offsetX / transform.drawWidth);
  const y0 = Math.max(0, -transform.offsetY / transform.drawHeight);

  return {
    x0,
    y0,
    x1: Math.min(1, x0 + spanX),
    y1: Math.min(1, y0 + spanY),
    croppedX: Math.max(0, 1 - spanX),
    croppedY: Math.max(0, 1 - spanY),
    boxWidth,
    boxHeight,
    sourceWidth,
    sourceHeight,
    transform
  };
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

export default {
  FIT,
  computeVideoTransform,
  visibleSourceRect,
  mapLandmark
};
