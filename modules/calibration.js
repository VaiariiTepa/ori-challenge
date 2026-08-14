/* ============================================================
   ORI-CHALLENGE — CALIBRATION (§6.2)
   Calibration versionnée : { schemaVersion, calAmp, quality,
   timestamp, cameraKey, facingMode, videoWidth, videoHeight,
   modelVersion }. Migration depuis l'ancien {calAmp,timestamp}.
   La caméra a un identifiant : flip/facing différent → la
   calibration est marquée revalider (invalidations documentées).
   ============================================================ */
import { getCalibration, saveCalibration } from './storage.js';

export const CAL_SCHEMA_VERSION = 2;
export const VALIDITY_MS = null; // null = pas d'expiration temporelle (fixe)

/** Construit un identifiant de caméra stable ({facingMode}:{w}x{h}). */
export function cameraKey({ facingMode = 'unknown', videoWidth = 0, videoHeight = 0 } = {}) {
  return `${facingMode}:${videoWidth}x${videoHeight}`;
}

/**
 * Normalise une calibration stockée : migre l'ancien {calAmp,timestamp} vers le
 * schéma v2. Retourne l'objet normalisé ou null si aucune calibration valide.
 */
export function normalizeCalibration(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const calAmp =
    Number(raw.calAmp) || Number(raw.amp) || (raw.calAmp === 0 ? 0 : null);
  if (!Number.isFinite(calAmp) || calAmp <= 0) return null;

  const normalized = {
    schemaVersion: raw.schemaVersion || CAL_SCHEMA_VERSION,
    calAmp,
    quality: Number.isFinite(Number(raw.quality)) ? Number(raw.quality) : undefined,
    timestamp: raw.timestamp || Date.now(),
    cameraKey: raw.cameraKey || null,
    facingMode: raw.facingMode || null,
    videoWidth: raw.videoWidth || 0,
    videoHeight: raw.videoHeight || 0,
    modelVersion: raw.modelVersion || null
  };
  return normalized;
}

/** Lit et normalise la calibration persistée (migration implicite). */
export function readCalibration() {
  return normalizeCalibration(getCalibration());
}

/** Enregistre une calibration au schéma v2. */
export function writeCalibration(cal) {
  const norm = normalizeCalibration(cal);
  if (!norm) return false;
  saveCalibration(norm);
  return true;
}

/**
 * Indique si la calibration persistée reste valide pour la caméra courante.
 * Retourne true si calib absente (pas encore calibré) [résultat attendu par l'app].
 * Une caméra DIFFÉRENTE (facing ou dimensions) → revalidation nécessaire (false).
 */
export function isCalibrationValidForCamera(cal, cam) {
  if (!cal) return true; // pas encore calibré → on peut entrer en calibration
  if (!cam) return true; // caméra inconnue → on ne bloque pas
  const want = cameraKey(cam);
  if (!cal.cameraKey) return true; // ancien schema sans cam : on admet (migration)
  return cal.cameraKey === want;
}

/**
 * Vrai si la calibration manque OU n'est plus valide pour la caméra courante
 * (flip / dimensions différentes) — point d'entrée unique branché sur les
 * boutons Lancer / Départ direct / Skip des 3 modes (P0-3).
 * Quand la caméra n'a jamais été ouverte dans cette session (videoWidth 0),
 * on compare au minimum le facingMode connu (pas de fausse revalidation à
 * froid), et une calibration sans facingMode (ancienne) est admise.
 */
export function needsRecalibration(cal, cam) {
  if (!cal) return true; // jamais calibré → calibration obligatoire
  if (!cam || !cam.facing) return false; // caméra inconnue → on ne bloque pas
  if (cam.videoWidth > 0) {
    // getCameraState() expose `facing` ; cameraKey() attend `facingMode`.
    return !isCalibrationValidForCamera(cal, {
      facingMode: cam.facing,
      videoWidth: cam.videoWidth,
      videoHeight: cam.videoHeight
    });
  }
  if (cal.facingMode && cal.facingMode !== cam.facing) return true;
  return false;
}

/** Construit une calibration schemaVersion 2 à partir du counter + état caméra. */
export function calibrationFromCounter(counter, cam) {
  const quality = counter.cycles.reduce((s, c) => s + (c.conf ?? 0), 0) / Math.max(1, counter.cycles.length);
  return {
    schemaVersion: CAL_SCHEMA_VERSION,
    calAmp: counter.calAmp,
    quality,
    cameraKey: cameraKey({ facingMode: cam.facing, videoWidth: cam.videoWidth, videoHeight: cam.videoHeight }),
    facingMode: cam.facing,
    deviceId: cam.deviceId || null,
    videoWidth: cam.videoWidth,
    videoHeight: cam.videoHeight,
    modelVersion: 'pose_landmarker_lite'
  };
}

/** Timeout de calibration : même horloge (performance) que le tick caméra (P0-1). */
export function calTimeoutElapsed(t, calStart, limitMs = 12000) {
  return t - calStart > limitMs;
}

export default {
  CAL_SCHEMA_VERSION,
  cameraKey,
  normalizeCalibration,
  readCalibration,
  writeCalibration,
  calibrationValidForCamera: isCalibrationValidForCamera,
  needsRecalibration,
  calibrationFromCounter,
  calTimeoutElapsed
};
