/* ============================================================
   ORI-CHALLENGE — DIAGNOSTIC TECHNIQUE EXPORTABLE (L8)
   Fonction pure, sans dépendance ni accès au navigateur : elle reçoit des
   valeurs déjà lues (voir diagnostic-collect.js) et ne garde que les champs
   d'une liste blanche. Toute valeur absente, invalide, non finie ou hors
   bornes devient null : jamais un succès inventé.

   Exclu par construction : images, vidéo, audio, landmarks, historique,
   scores, nom, calibration, identifiants d'appareil (deviceId/groupId),
   user agent, URL et paramètres de page, stockage, journaux, date et heure.
   Aucun champ texte libre : uniquement des énumérations, nombres bornés et
   arrondis, et booléens. C'est une minimisation, pas un anonymat absolu :
   des capacités techniques combinées restent des informations d'appareil.
   ============================================================ */

export const DIAGNOSTIC_SCHEMA = 'ori-diagnostic';
export const DIAGNOSTIC_VERSION = 1;

const BACKENDS = ['starting', 'worker', 'loading-main', 'main', 'failed'];
const MODELS = ['lite', 'full'];
const FACINGS = ['user', 'environment'];
const FITS = ['cover', 'contain'];
const RESIZE_MODES = ['none', 'crop-and-scale'];

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    && Object.getPrototypeOf(value) === Object.prototype;
}

function section(value) {
  return isPlainObject(value) ? value : {};
}

/** Nombre fini dans [min, max], arrondi à `digits` décimales ; sinon null. */
function bounded(value, min, max, digits = 0) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max) return null;
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

function flag(value) {
  return typeof value === 'boolean' ? value : null;
}

function oneOf(value, allowed) {
  return typeof value === 'string' && allowed.includes(value) ? value : null;
}

function appVersion(value) {
  return typeof value === 'string' && /^\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(value) ? value : null;
}

function orientationOf(width, height) {
  if (!width || !height) return null;
  if (width > height * 1.05) return 'landscape';
  if (height > width * 1.05) return 'portrait';
  return 'square';
}

/**
 * Construit le diagnostic v1. `input` peut être incomplet ou corrompu :
 * la sortie a toujours exactement la même structure de clés.
 */
export function buildDiagnostic(input) {
  const source = section(input);
  const camera = section(source.camera);
  const engine = section(source.engine);
  const environment = section(source.environment);
  const rejects = section(engine.counterRejects);
  const width = bounded(camera.width, 1, 8192);
  const height = bounded(camera.height, 1, 8192);

  return {
    schema: DIAGNOSTIC_SCHEMA,
    schemaVersion: DIAGNOSTIC_VERSION,
    appVersion: appVersion(source.appVersion),
    camera: {
      active: flag(camera.active),
      facing: oneOf(camera.facing, FACINGS),
      fit: oneOf(camera.fit, FITS),
      orientation: orientationOf(width, height),
      width,
      height,
      frameRate: bounded(camera.frameRate, 1, 240),
      resizeMode: oneOf(camera.resizeMode, RESIZE_MODES),
      visibleHeightPct: bounded(camera.visibleHeightPct, 0, 100),
      lightLow: flag(camera.lightLow)
    },
    model: {
      requested: oneOf(source.modelRequested, MODELS),
      loaded: oneOf(source.modelLoaded, MODELS)
    },
    engine: {
      backend: oneOf(engine.backend, BACKENDS),
      targetHz: bounded(engine.targetHz, 1, 120),
      inferenceHz: bounded(engine.inferenceHz, 0, 120, 1),
      inferenceMsP50: bounded(engine.inferenceMsP50, 0, 10000),
      inferenceMsP95: bounded(engine.inferenceMsP95, 0, 10000),
      throttled: flag(engine.throttled),
      poseAgeMs: bounded(engine.poseAgeMs, 0, 60000),
      rejectedFrames: bounded(engine.rejectedFrames, 0, 1e6),
      counterRejects: {
        amplitude: bounded(rejects.amplitude, 0, 1e6),
        interval: bounded(rejects.interval, 0, 1e6)
      }
    },
    environment: {
      secureContext: flag(environment.secureContext),
      serviceWorkerControlled: flag(environment.serviceWorkerControlled),
      offlineShellReady: flag(environment.offlineShellReady),
      offlineFullModelReady: flag(environment.offlineFullModelReady),
      standalone: flag(environment.standalone),
      reducedMotion: flag(environment.reducedMotion)
    }
  };
}

export default { buildDiagnostic, DIAGNOSTIC_SCHEMA, DIAGNOSTIC_VERSION };
