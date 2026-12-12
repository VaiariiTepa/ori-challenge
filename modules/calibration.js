/* ============================================================
   ORI-CHALLENGE — CALIBRATION (§6.2)
   Calibration versionnée : { schemaVersion, calAmp, quality,
   timestamp, cameraKey, facingMode, videoWidth, videoHeight,
   modelVersion }. Migration depuis l'ancien {calAmp,timestamp}.
   La caméra a un identifiant : flip/facing différent → la
   calibration est marquée revalider (invalidations documentées).
   ============================================================ */
import { getCalibration, saveCalibration, getSettings } from './storage.js';
import { CALIBRATION_SIGNAL_VERSION } from './measurement-version.js';

export const CAL_SCHEMA_VERSION = 2;
export const VALIDITY_MS = null; // null = pas d'expiration temporelle (fixe)

/* ---------- CAM-12 : version du modèle de pose ----------
   L'amplitude calibrée dépend du modèle qui produit les landmarks (lite et
   full n'ont ni le même bruit ni la même stabilité). Une calibration porte
   donc la version du modèle RÉELLEMENT chargé, publiée par modes.js via
   setActiveModelVersion() (calibration.js ne dépend pas de modes.js, qui
   embarque MediaPipe). Une calibration sans modelVersion date d'avant ce
   champ : elle a été faite avec le seul modèle d'alors, lite. */
export const DEFAULT_MODEL_VERSION = 'pose_landmarker_lite';

/** 'lite' | 'full' → identifiant de version stocké dans la calibration. */
export function modelVersionForId(id) {
  return id === 'full' ? 'pose_landmarker_full' : DEFAULT_MODEL_VERSION;
}

let activeModelVersionValue = null;

/** Publié par modes.js au chargement du modèle (null au déchargement). */
export function setActiveModelVersion(version) {
  activeModelVersionValue = typeof version === 'string' && version ? version : null;
}

/** Modèle chargé ; à défaut, celui que le prochain chargement utilisera (réglage). */
export function activeModelVersion() {
  if (activeModelVersionValue) return activeModelVersionValue;
  try { return modelVersionForId(getSettings().poseModel); } catch { return DEFAULT_MODEL_VERSION; }
}

/* CAM-18 : constantes du résumé robuste (médiane / MAD). */
const MAD_TOLERANCE_FACTOR = 3.5;
const MEDIAN_TOLERANCE_RATIO = 0.18;
// Plancher de la MAD relatif à la médiane : avec 3 cycles dont 2 égaux, la
// MAD vaut 0 et la tolérance tombait à 18 % — le 3e cycle, pourtant cohérent,
// était rejeté et la calibration échouait. Le plancher (10 % de la médiane →
// tolérance ≥ 35 %) reste sous la dispersion maximale admise (45 %), qui
// continue de refuser les séries réellement incohérentes.
const MAD_FLOOR_RATIO = 0.1;

/** Médiane vraie : moyenne des deux valeurs centrales quand le nombre est pair. */
function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

/**
 * Résume 3 à 5 mouvements de calibration sans laisser un mouvement parasite
 * déplacer le seuil. Le médian/MAD est volontairement pur et testable sans
 * caméra : les modes peuvent donc refuser une calibration avant sa sauvegarde.
 */
export function summarizeCalibrationCycles(cycles, {
  minAccepted = 3,
  minAmplitude = 0.025,
  maxRelativeSpread = 0.45
} = {}) {
  // CAM-18 : cycles null / non objets / amplitude non finie ignorés.
  const candidates = (Array.isArray(cycles) ? cycles : [])
    .filter((cycle) => cycle && typeof cycle === 'object' && cycle.valid !== false)
    .map((cycle) => ({ ...cycle, amp: Number(cycle.amp) }))
    .filter((cycle) => Number.isFinite(cycle.amp) && cycle.amp >= minAmplitude);
  if (candidates.length < minAccepted) {
    return { ok: false, reason: 'not-enough-samples', amplitude: 0, quality: 0, rejected: 0, accepted: [] };
  }

  const sorted = [...candidates].sort((a, b) => a.amp - b.amp);
  const center = median(sorted.map((cycle) => cycle.amp));
  const mad = Math.max(
    median(sorted.map((cycle) => Math.abs(cycle.amp - center))),
    center * MAD_FLOOR_RATIO
  );
  const tolerance = Math.max(center * MEDIAN_TOLERANCE_RATIO, mad * MAD_TOLERANCE_FACTOR);
  const accepted = sorted.filter((cycle) => Math.abs(cycle.amp - center) <= tolerance);
  const rejected = sorted.length - accepted.length;
  if (accepted.length < minAccepted) {
    return { ok: false, reason: 'outliers', amplitude: center, quality: 0, rejected, accepted };
  }

  const values = accepted.map((cycle) => cycle.amp);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const relativeSpread = (max - min) / Math.max(center, minAmplitude);
  if (relativeSpread > maxRelativeSpread) {
    return { ok: false, reason: 'dispersion', amplitude: center, quality: 0, rejected, accepted, relativeSpread };
  }

  const confidence = accepted.reduce((sum, cycle) => sum + Math.max(0, Math.min(1, Number(cycle.conf) || 0)), 0) / accepted.length;
  const consistency = Math.max(0, 1 - relativeSpread / maxRelativeSpread);
  return {
    ok: true,
    amplitude: median(values),
    quality: Math.max(0, Math.min(1, confidence * 0.65 + consistency * 0.35)),
    rejected,
    accepted,
    relativeSpread
  };
}

/**
 * Construit un identifiant de caméra stable. Priorité au deviceId (identifie
 * physiquement la caméra). Fallback : facingMode + ratio grossier (ex: "portrait-9:16").
 * Les dimensions exactes sont exclues pour éviter les invalidations intempestives
 * quand le navigateur renégocie la résolution dynamiquement (contraintes thermiques).
 */
export function cameraKey({ facingMode = 'unknown', videoWidth = 0, videoHeight = 0, deviceId = null } = {}) {
  if (deviceId) return `device:${deviceId}`;
  // Ratio grossier : on bucketise pour éviter les variations de pixels
  const ratio = videoWidth > 0 && videoHeight > 0 ? videoWidth / videoHeight : 0;
  let ratioBucket = 'unknown';
  if (ratio > 0) {
    if (ratio < 0.6) ratioBucket = 'portrait-9:16';      // ~0.56
    else if (ratio < 0.85) ratioBucket = 'portrait-3:4'; // ~0.75
    else if (ratio < 1.15) ratioBucket = 'square';        // ~1.0
    else if (ratio < 1.5) ratioBucket = 'landscape-4:3';  // ~1.33
    else ratioBucket = 'landscape-16:9';                   // ~1.78
  }
  return `${facingMode}:${ratioBucket}`;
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

  let cameraKeyVal = raw.cameraKey || null;
  // Compatibilité ascendante : convertir l'ancien format "facing:WxH"
  // en nouveau format bucketisé "facing:ratioBucket".
  if (cameraKeyVal) {
    const legacyMatch = cameraKeyVal.match(/^(.+):(\d+)x(\d+)$/);
    if (legacyMatch) {
      const w = parseInt(legacyMatch[2], 10);
      const h = parseInt(legacyMatch[3], 10);
      cameraKeyVal = cameraKey({ facingMode: legacyMatch[1], videoWidth: w, videoHeight: h });
    }
  }

  const normalized = {
    schemaVersion: raw.schemaVersion || CAL_SCHEMA_VERSION,
    calAmp,
    quality: Number.isFinite(Number(raw.quality)) ? Number(raw.quality) : undefined,
    timestamp: raw.timestamp || Date.now(),
    cameraKey: cameraKeyVal,
    deviceId: raw.deviceId || null,
    facingMode: raw.facingMode || null,
    videoWidth: raw.videoWidth || 0,
    videoHeight: raw.videoHeight || 0,
    modelVersion: raw.modelVersion || null,
    signalVersion: Number.isInteger(raw.signalVersion) && raw.signalVersion > 0 ? raw.signalVersion : 1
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
  // Compatibilité ascendante : ancien format cameraKey "facing:WxH" → on
  // bucketise pour comparer au nouveau format "facing:ratioBucket".
  const legacyMatch = cal.cameraKey.match(/^(.+):(\d+)x(\d+)$/);
  if (legacyMatch) {
    const w = parseInt(legacyMatch[2], 10);
    const h = parseInt(legacyMatch[3], 10);
    const legacyKey = cameraKey({ facingMode: legacyMatch[1], videoWidth: w, videoHeight: h });
    return legacyKey === want;
  }
  return cal.cameraKey === want;
}

/**
 * Vrai si la calibration manque OU n'est plus valide pour la caméra courante
 * (flip / dimensions différentes) — point d'entrée unique branché sur les
 * boutons Lancer / Départ direct / Skip des 3 modes (P0-3).
 * Quand la caméra n'a jamais été ouverte dans cette session (videoWidth 0),
 * on compare au minimum le facingMode connu (pas de fausse revalidation à
 * froid), et une calibration sans facingMode (ancienne) est admise.
 * CAM-12 : une calibration faite avec un autre modèle de pose (lite ↔ full)
 * doit être refaite. `modelVersion` absent = calibration antérieure au champ,
 * donc faite en lite : elle reste valide tant que le modèle actif est lite.
 */
export function needsRecalibration(cal, cam, modelVersion = activeModelVersion()) {
  if (!cal) return true; // jamais calibré → calibration obligatoire
  if ((cal.signalVersion || 1) !== CALIBRATION_SIGNAL_VERSION) return true;
  if ((cal.modelVersion || DEFAULT_MODEL_VERSION) !== (modelVersion || DEFAULT_MODEL_VERSION)) return true;
  if (!cam || !cam.facing) return false; // caméra inconnue → on ne bloque pas
  // P1-05 : même quand videoWidth==0, un changement de périphérique physique doit invalider
  if (cal.deviceId && cam.deviceId && cal.deviceId !== cam.deviceId) return true;
  if (cam.videoWidth > 0) {
    // getCameraState() expose `facing` ; cameraKey() attend `facingMode`.
    return !isCalibrationValidForCamera(cal, {
      deviceId: cam?.deviceId || null,
      facingMode: cam.facing,
      videoWidth: cam.videoWidth,
      videoHeight: cam.videoHeight
    });
  }
  if (cal.facingMode && cal.facingMode !== cam.facing) return true;
  return false;
}

/** Construit une calibration schemaVersion 2 à partir du counter + état caméra. */
export function calibrationFromCounter(counter, cam, summary = null) {
  const quality = summary?.quality ?? counter.cycles.reduce((s, c) => s + (c.conf ?? 0), 0) / Math.max(1, counter.cycles.length);
  return {
    schemaVersion: CAL_SCHEMA_VERSION,
    calAmp: counter.calAmp,
    quality,
    cameraKey: cameraKey({ facingMode: cam.facing, videoWidth: cam.videoWidth, videoHeight: cam.videoHeight, deviceId: cam.deviceId }),
    facingMode: cam.facing,
    deviceId: cam.deviceId || null,
    videoWidth: cam.videoWidth,
    videoHeight: cam.videoHeight,
    // CAM-12 : modèle réellement chargé (publié par modes.js), plus de valeur en dur.
    modelVersion: activeModelVersion(),
    signalVersion: CALIBRATION_SIGNAL_VERSION
  };
}

/** Timeout de calibration : même horloge (performance) que le tick caméra (P0-1). */
export function calTimeoutElapsed(t, calStart, limitMs = 12000) {
  return t - calStart > limitMs;
}

/* ---------- P1-10 : préconditions communes aux 3 modes ----------
   Avant, Challenge exigeait bodyPx >= 260 + mesure lumière + fullBody, mais
   Fun/Rythmé n'en vérifiaient rien : une même caméra pouvait calibrer un
   sujet trop petit/sombre/coupé dans Fun et être refusée en Challenge.
   Ces constantes et cet évaluateur sont la source de vérité unique : les
   écarts volontaires doivent être explicites et testés. */
export const CAL_MIN_BODY_PX = 260;
export const CAL_LIGHT_MIN_MEAN = 35;
export const CAL_LIGHT_MAX_CLIPPED = 0.35;
export const CAL_POSE_MIN_VIS = 0.5;
export const CAL_ANGLE_MAX_DEG = 35;

/** Évalue les checks qui dérivent uniquement du signal (sans lumière). */
export function baseCalibrationChecks(sig) {
  if (!sig || typeof sig.visMin !== 'number') return null;
  return {
    pose: sig.visMin > CAL_POSE_MIN_VIS,
    angle: sig.deg <= CAL_ANGLE_MAX_DEG,
    frame: sig.inFrame,
    size: sig.bodyPx >= CAL_MIN_BODY_PX,
    fullBodyFramed: sig.fullBodyFramed,
    bodyPx: sig.bodyPx
  };
}

/** Vrai si la lumière est suffisante (mean et clipped dans les bornes). */
export function isLightOk(lightInfo) {
  if (!lightInfo || typeof lightInfo.mean !== 'number') return true; // pas de mesure → ne bloque pas
  return lightInfo.mean >= CAL_LIGHT_MIN_MEAN && lightInfo.clipped < CAL_LIGHT_MAX_CLIPPED;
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
  summarizeCalibrationCycles,
  calTimeoutElapsed
};
