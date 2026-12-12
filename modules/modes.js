/* ============================================================
   ORI-CHALLENGE — MODES (Feature 2)
   Source : ROADMAP (module modes.js), skill on-device-pose-counting
   MediaPipe PoseLandmarker (lite, GPU/CPU), OneEuro filter,
   comptage fa'arapu (hystérésis + calibration adaptative),
   3 profils de vitesse, angle face/dos worldLandmarks.
   ============================================================ */

// MediaPipe tasks-vision versionné LOCALEMENT (vendor/) : bundle ESM, WASM
// (SIMD + nosimd) et modèle .task précachés par le service worker → offline
// réel dès le premier lancement (voir vendor/README.md pour la provenance +
// sha256, et OFFLINE-STATUS.md).
//
// Version du runtime — source unique de vérité, à changer ici et dans
// pose-worker.js (l'import statique ne peut pas être interpolé).
// Vérifié le 2026-08-28 : l'API de PoseLandmarker est strictement identique
// entre 0.10.14 et 1.0.1 (mêmes options, mêmes valeurs par défaut, mêmes
// types de retour). Voir docs/AUDIT-CAMERA-POSE.md §P2-6.
import { FilesetResolver, PoseLandmarker } from '../vendor/mediapipe/1.0.1/vision_bundle.mjs';
import { video } from './video.js';
import { getSettings } from './storage.js';
import { scheduler } from './pose-scheduler.js';
import { PoseState } from './pose-state.js';
import { PoseWorkerClient, installNetworkGuard } from './pose-worker-client.js';
import { setEngineStatus } from './camera-controller.js';
import { setActiveModelVersion, modelVersionForId } from './calibration.js';
import { hasTrackingGap } from './motion-sample.js';

// Base absolue dérivée d'import.meta.url : insensible au chemin de déploiement
// (résolue contre modules/modes.js, pas contre la page — un chemin relatif
// fourni à FilesetResolver serait résolu contre l'URL de la page et casserait
// l'app dès qu'elle n'est pas servie à la racine de l'origine).
const VENDOR_BASE = new URL('../vendor/mediapipe/1.0.1/', import.meta.url).href;
// Deux modèles au même format .task (sha256 en vendor/README.md) :
// - lite : précaché, utilisé par défaut ;
// - full : ~9,4 Mo, chargé à la demande via le réglage « Qualité d'analyse ».
export const MODELS = {
  lite: VENDOR_BASE + 'pose_landmarker_lite.task',
  full: VENDOR_BASE + 'pose_landmarker_full.task'
};
const MODEL_URL = MODELS.lite;

// P2.3 — Seuils MediaPipe explicites centralisés. Ces valeurs sont testées
// pour des mouvements rapides (ori, danse tahitienne). Point de départ
// recommandé par la documentation MediaPipe, ajusté terrain.
export const POSE_OPTIONS = {
  minPoseDetectionConfidence: 0.55,
  minPosePresenceConfidence: 0.55,
  minTrackingConfidence: 0.45
};

/* ---------- Profils de vitesse (validation appareil/danse à maintenir) ---------- */

export const speedProfiles = {
  standard: { label: 'Standard',  minInterval: 110, slowAt: 360, ampFactor: 0.52, thresholdFactor: 0.22 }, // 1–3 tours/s
  rapide:   { label: 'Rapide',    minInterval: 90,  slowAt: 240, ampFactor: 0.38, thresholdFactor: 0.19 }, // 3–5 tours/s
  turbo:    { label: 'Très rapide', minInterval: 80, slowAt: 210, ampFactor: 0.28, thresholdFactor: 0.16 }  // 5+ tours/s
};

export const tempos = {
  sprint:    { id: 'sprint', label: 'Sprint',      dur: 15000, metric: 'count', hint: 'Explosif — bats ton record' },
  endurance: { id: 'endurance', label: 'Endurance', dur: 60000, metric: 'count', hint: 'Régulier sur la durée' },
  cadence:   { id: 'cadence', label: 'Cadence max', dur: 30000, metric: 'peak',  hint: 'Le plus de tours/s possible' }
};

/* ---------- OneEuro filter (recopié du moteur validé) ---------- */

export class OneEuro {
  constructor(mc = 1, b = 0.007, dc = 1) {
    this.mc = mc; this.b = b; this.dc = dc;
    this.x = null; this.dx = 0; this.t = null;
  }
  a(c, dt) {
    const tau = 1 / (2 * Math.PI * c);
    return 1 / (1 + tau / dt);
  }
  filter(x, t) {
    if (this.t === null) { this.t = t; this.x = x; return x; }
    const dt = Math.max((t - this.t) / 1000, 1 / 240);
    const dx = (x - this.x) / dt;
    this.t = t;
    this.dx = this.a(this.dc, dt) * dx + (1 - this.a(this.dc, dt)) * this.dx;
    this.x = this.a(this.mc + this.b * Math.abs(this.dx), dt) * x
      + (1 - this.a(this.mc + this.b * Math.abs(this.dx), dt)) * this.x;
    return this.x;
  }
}

/* ---------- Counter (hystérésis + calibration adaptative) ----------
   Classe exportée en plus de l'instance : elle est pure (pas de DOM, pas de
   caméra, pas de MediaPipe) et sert de banc de test sur signal synthétique
   (tests/test-counter-synth.js). Ne pas la faire dépendre de l'environnement. */
const NEVER_HIT_T = -1e9; // sentinelle « aucun passage compté » pour Counter.last
// Préserver la bande de mouvements 1–6 Hz. La coupure historique à 1 Hz
// rendait une calibration lente incompatible avec une accélération, même à
// amplitude corporelle constante. Seuils d'amplitude et hystérésis restent
// actifs ; les tests couvrent aussi immobilité, bruit et dérive lente.
const COUNTER_CUTOFF_HZ = 8;
export class Counter {
  constructor() {
    this.calAmp = 0.05;
    this.speed = 'standard';
    this.reset();
  }
  reset(startAt = null) {
    this.resetTracking();
    this.last = NEVER_HIT_T;
    this.cycles = [];
    this.marks = [];
    this.t0 = Number.isFinite(startAt) ? startAt : null;
    // Rejets mesurables : amplitude insuffisante / période réfractaire.
    this.rejected = { amplitude: 0, interval: 0 };
  }
  /** Conserve le score et son horloge, oublie le trajet non observé. */
  resetTracking() {
    this.a = new OneEuro(COUNTER_CUTOFF_HZ, 0.007);
    this.b = new OneEuro(COUNTER_CUTOFF_HZ, 0.007);
    this.mean = [];
    this.buf = [];
    this.lp = null;
    this.lpT = null;
    this.armed = false;
    this.sampleT = null;
    this.continuityBroken = true;
    this.vis = []; // P2-01 : fenêtre temporelle 2000 ms (purgée sur t)
  }
  setCalibration(amp) {
    this.calAmp = Math.max(0.025, Math.min(0.16, amp));
  }
  /**
   * I1 / MOD-09 : décale toutes les références temporelles internes de
   * `deltaMs` (durée d'une pause de visibilité). Après la reprise, les
   * horodatages rVFC ont sauté de `deltaMs` : sans ce décalage, la pause
   * comptait dans la durée (cadence moyenne faussée), vidait d'un coup les
   * fenêtres glissantes et faussait l'intervalle du premier cycle repris.
   * Décalés, l'historique et les filtres voient une session continue.
   */
  shiftClock(deltaMs) {
    const delta = Number(deltaMs);
    if (!Number.isFinite(delta) || delta === 0) return;
    if (this.t0 !== null) this.t0 += delta;
    if (this.lpT !== null) this.lpT += delta;
    if (this.sampleT !== null) this.sampleT += delta;
    if (this.last > NEVER_HIT_T) this.last += delta;
    for (const filter of [this.a, this.b]) {
      if (filter && filter.t !== null) filter.t += delta;
    }
    for (const list of [this.mean, this.buf, this.vis, this.cycles]) {
      for (const sample of list) sample.t += delta;
    }
    this.marks = this.marks.map((t) => t + delta);
  }
  push(t, sa, sb, vis, learning = false) {
    if (![t, sa, sb, vis].every(Number.isFinite) || (this.sampleT !== null && t <= this.sampleT)) {
      return { v: this.lp ?? 0, thr: 0, hit: false, p2p: 0 };
    }
    if (hasTrackingGap(this.sampleT, t)) this.resetTracking();
    this.sampleT = t;
    // P1-02 : t0 ancré sur la même horloge que t (performance.now via rVFC), jamais Date.now
    if (this.t0 === null) this.t0 = t;
    const raw = 0.72 * this.a.filter(sa, t) + 0.28 * this.b.filter(sb, t);
    this.mean.push({ t, raw });
    while (this.mean.length && t - this.mean[0].t > 550) this.mean.shift();
    const avg = this.mean.reduce((s, p) => s + p.raw, 0) / this.mean.length;
    const d = raw - avg;

    // La moyenne glissante retire la dérive ; ce lissage coupe à 12 Hz.
    if (this.lp === null) {
      this.lp = d; this.lpT = t;
    } else {
      const dt = Math.max((t - this.lpT) / 1000, 1 / 240);
      const tau = 1 / (2 * Math.PI * 12);
      const al = dt / (dt + tau);
      this.lp += al * (d - this.lp);
      this.lpT = t;
    }
    const v = this.lp;

    this.buf.push({ t, v });
    while (this.buf.length && t - this.buf[0].t > 3000) this.buf.shift();
    // P2-01 : moyenne de visibilité sur fenêtre temporelle 2000 ms (FPS-indépendant)
    this.vis.push({ t, v: vis });
    while (this.vis.length && t - this.vis[0].t > 2000) this.vis.shift();

    let hi = -1e9, lo = 1e9;
    for (const p of this.buf) {
      if (t - p.t > 1800) continue;
      hi = Math.max(hi, p.v);
      lo = Math.min(lo, p.v);
    }
    const p2p = hi - lo;
    const profile = speedProfiles[this.speed] || speedProfiles.standard;
    // Cœur validé (REVUE-LOGIQUE-2026-08-31) : seuils ancrés sur la calibration
    // filtrée et intervalle réfractaire fixe par profil. Ne pas les rendre
    // adaptatifs sans validation sur des danseurs réels.
    const adaptive = learning
      ? Math.max(0.006, p2p * 0.22)
      : Math.max(0.006, this.calAmp * profile.thresholdFactor);
    const minAmp = learning ? 0.025 : this.calAmp * profile.ampFactor;

    let hit = false;
    if (v < -adaptive) this.armed = true;
    if (this.armed && v > adaptive) {
      this.armed = false;
      // P1-01 : ne pas créer de faux trou réfractaire quand p2p < minAmp
      if (p2p < minAmp) {
        // amplitude insuffisante → on ne touche pas à last, le prochain pic reste détectable
        this.rejected.amplitude++;
      } else if (t - this.last >= profile.minInterval) {
        const iv = this.cycles.length && !this.continuityBroken ? t - this.last : null;
        const prev = this.cycles.slice(-3).map((c) => c.iv).filter(Boolean);
        let reg = 1;
        if (prev.length && iv !== null) {
          const pm = prev.reduce((s, x) => s + x, 0) / prev.length;
          reg = Math.max(0, 1 - Math.abs(iv - pm) / pm);
        }
        const va = this.vis.length ? this.vis.reduce((s, x) => s + x.v, 0) / this.vis.length : 0;
        const conf = Math.max(0, Math.min(1,
          0.42 * va + 0.34 * reg + 0.24 * Math.min(1, p2p / Math.max(this.calAmp, 0.04))
        ));
        this.cycles.push({ t, iv, amp: p2p, conf });
        this.marks.push(t);
        hit = true;
        this.last = t;
        this.continuityBroken = false;
      } else {
        // P1-2 : p2p suffisant mais intervalle réfractaire — rejet mesuré.
        this.rejected.interval++;
      }
      // si p2p >= minAmp mais intervalle trop court → on garde last intact (pas de trou)
    }
    while (this.marks.length && t - this.marks[0] > 3000) this.marks.shift();
    return { v, thr: adaptive, hit, p2p };
  }
  metrics(now) {
    const dur = Math.max(1, now - this.t0) / 1000;
    const c = this.cycles;
    let peak = 0;
    for (let i = 0; i < c.length; i++) {
      let n = 0;
      // Fenêtre (t - 3 s, t] : compter les deux bornes ajoutait 1/3 tour/s
      // aux cadences parfaitement constantes (2 Hz devenait 2,333 Hz).
      for (let j = i; j >= 0 && c[i].t - c[j].t < 3000 - 1e-6; j--) n++;
      peak = Math.max(peak, n / 3);
    }
    const iv = c.map((x) => x.iv).filter(Boolean);
    let reg = 0;
    if (iv.length > 2) {
      const m = iv.reduce((s, x) => s + x, 0) / iv.length;
      const sd = Math.sqrt(iv.reduce((s, x) => s + (x - m) ** 2, 0) / iv.length);
      reg = Math.max(0, Math.min(1, 1 - sd / m));
    }
    return {
      count: c.length,
      peak,
      avg: c.length / dur,
      reg,
      amp: this.calAmp,
      conf: c.length ? c.reduce((s, x) => s + x.conf, 0) / c.length : 0,
      rejected: { amplitude: this.rejected.amplitude, interval: this.rejected.interval }
    };
  }
  get count() { return this.cycles.length; }
}

export const counter = new Counter();

/* ---------- MediaPipe ---------- */

let landmarker = null;
let modelReady = false;
let lastLandmarks = null;
let lastWLandmarks = null; // worldLandmarks de la dernière pose (rendu/angle)
let workerClient = null;
// CAM-10 : client Worker en cours de démarrage (avant `ready`). stopDetection()
// doit pouvoir l'arrêter : sinon il deviendrait workerClient APRÈS la
// fermeture de la caméra (Worker orphelin) ou la promesse resterait pendante.
let pendingClient = null;
// Génération de chargement : incrémentée par stopDetection(). Un chargement
// commencé avant est périmé : il libère ce qu'il a créé et se résout à null.
let loadGeneration = 0;
// CAM-12 : identifiant ('lite' | 'full') du modèle réellement chargé.
let loadedModelId = null;
const poseState = new PoseState({ maxAgeMs: 400 });
let poseBackend = 'none';
let loadPromise = null; // P2.F : une seule promesse de chargement (anti-concurrent)
// P0.4 : état backend explicite + circuit breaker pour fallback automatique.
let backendState = 'starting'; // 'starting' | 'worker' | 'loading-main' | 'main' | 'failed'
let workerErrorsInSession = 0; // compteur d'erreurs worker (circuit breaker)
// P0-1 : timeouts worker CONSÉCUTIFS. Un décrochage isolé arrive sur mobile
// (le temps que le worker chauffe) : seuls des timeouts répétés sans le
// moindre résultat signifient que le worker est réellement muet.
let consecutiveTimeouts = 0;
// CAM-09 : chaque timeout est suivi d'une attente d'expiration de même durée
// (le client n'empile pas de frames) — 8 timeouts consécutifs ≈ 4 s au
// minimum (timeout plancher 250 ms), davantage si le timeout s'est adapté.
const WORKER_TIMEOUT_BEFORE_FALLBACK = 8;
// P0-2 : après un échec worker, ne plus retenter le worker dans la même
// session ; et ne tenter le repli principal qu'une seule fois.
let preferMainThread = false;
let mainFallbackTried = false;
// P2 : antiflicker — PoseState garde la dernière pose 400 ms (maxAgeMs).
// Une absence isolée de landmarks (clignotement) ne doit pas effacer la pose :
// on tolère 1 miss, on invalide seulement après 2 échecs consécutifs.
let consecutiveEmptyResults = 0;

const clockNow = () => (typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now());

/** Contrat commun Worker/principal : une pose conservée pour l'affichage
 * n'est jamais un nouvel échantillon de mesure. Deux pertes consécutives
 * invalident l'affichage ; le timestamp reste celui de la frame analysée. */
function acceptPoseResult(landmarks, worldLandmarks, timestamp) {
  if (!Array.isArray(landmarks) || !landmarks.length) {
    consecutiveEmptyResults++;
    if (consecutiveEmptyResults >= 2) {
      poseState.clear();
      lastLandmarks = lastWLandmarks = null;
    }
    return;
  }
  consecutiveEmptyResults = 0;
  poseState.update({ landmarks, worldLandmarks: worldLandmarks || null }, timestamp);
}

function consumePose(now) {
  const peeked = poseState.peek(now);
  if (!peeked) {
    lastLandmarks = lastWLandmarks = null;
    return null;
  }
  lastLandmarks = peeked.result.landmarks;
  lastWLandmarks = peeked.result.worldLandmarks;
  setEngineStatus('ready');
  return {
    ...peeked.result,
    cached: peeked.cached,
    timestamp: poseState.lastTimestamp,
    ageMs: poseState.age(now)
  };
}

/** Diagnostic local uniquement ; lire l'âge ne consomme jamais la pose. */
export function poseAgeMs(now = clockNow()) {
  return poseState.age(now);
}

/**
 * Détection via worker : envoi throttlé + lecture de l'état découplé.
 * @returns {{landmarks: any, worldLandmarks: any, cached: boolean}|null}
 */
function detectWithWorker(timestamp) {
  const now = timestamp ?? clockNow();
  // §6.1 : le cap Hz s'applique AUSSI au chemin worker. Sans lui,
  // createImageBitmap + postMessage partent à CHAQUE frame vidéo (~30 Hz+),
  // saturant le main thread (décodage bitmap) et le worker. canInfer limite à
  // target Hz (24) comme le chemin main thread et alimente les métriques
  // (rejets). endInference est appelé à l'arrivée du résultat (onResult) ou
  // immédiatement si l'envoi échoue (P0.3 correction).
  if (scheduler.canInfer(now)) {
    /** @type {Promise<boolean>|boolean|undefined} */
    const result = workerClient?.request(video, now);
    // P0.3 / P1 : request() est async → toujours une Promise (truthy), même
    // quand elle résout à `false` (busy/worker fermé/bitmap invalide). Ne jamais
    // faire `if (!request(...))`. Le seul test valide est `.then(sent => ...)`.
    // Déjà géré ici : si l'envoi échoue, on libère immédiatement le verrou
    // scheduler, sinon le verrou sera libéré à l'arrivée du résultat/timeout/frame-error.
    if (result && typeof result.then === 'function') {
      result.then((sent) => {
        if (!sent) scheduler.endInference(now);
      }).catch(() => scheduler.endInference(now));
    } else {
      scheduler.endInference(now);
    }
  }
  // cached est déterminé par le compteur de version de PoseState.peek : un
  // résultat n'est « cached » que s'il a déjà été consommé (pose ré-émise
  // sans nouvelle inférence), et non parce qu'il est plus ancien que le tick
  // courant — ce qui en mode worker est structurellement toujours le cas.
  return consumePose(now);
}

/** Oublie la pose courante et libère le verrou d'inférence (pose périmée). */
function resetPoseTracking() {
  lastLandmarks = null;
  lastWLandmarks = null;
  consecutiveEmptyResults = 0;
  poseState.clear();
  scheduler.reset();
}

function stopDetection() {
  // Tout chargement en vol devient périmé (il libérera ce qu'il crée).
  loadGeneration++;
  // CAM-10 : un Worker en cours de démarrage est arrêté ; son start() rejette.
  try { pendingClient?.stop(); } catch { /* déjà arrêté */ }
  pendingClient = null;
  workerClient?.stop();
  workerClient = null;
  // CAM-02 : libérer le graphe WASM/WebGL du landmarker principal au lieu de
  // l'abandonner au ramasse-miettes (qui ne libère pas la mémoire WASM).
  try { landmarker?.close?.(); } catch { /* fermeture best effort */ }
  landmarker = null;
  modelReady = false;
  loadedModelId = null;
  setActiveModelVersion(null);
  // Reset du gate de chargement : sans ça, loadModel() retourne la promesse
  // résolue périmée, la 2e session démarre avec workerClient/landmarker=null
  // et detect() ne renvoie que null (« Analyse inactive »).
  loadPromise = null;
  resetPoseTracking();
  poseBackend = 'none';
  backendState = 'starting';
  workerErrorsInSession = 0;
  // P0-1/P0-2 : la caméra est fermée, la prochaine session repart d'une page
  // blanche — le worker peut être retenté même s'il avait échoué avant.
  consecutiveTimeouts = 0;
  preferMainThread = false;
  mainFallbackTried = false;
}

/**
 * CAM-12 : identifiant du modèle de pose ('lite' | 'full'). C'est celui
 * réellement chargé s'il y en a un ; sinon celui que le prochain chargement
 * utilisera (réglage « Qualité d'analyse »).
 */
export function currentModelId() {
  if (loadedModelId) return loadedModelId;
  try {
    const wanted = getSettings().poseModel;
    return MODELS[wanted] ? wanted : 'lite';
  } catch { return 'lite'; }
}

/** L8 : modèle réellement chargé ('lite' | 'full'), null si aucun. */
export function loadedModel() {
  return loadedModelId;
}

/** Modèle effectivement utilisé, d'après le réglage « Qualité d'analyse ». */
export function currentModelUrl() {
  return MODELS[currentModelId()] || MODELS.lite;
}

function markModelLoaded(modelId) {
  loadedModelId = modelId;
  setActiveModelVersion(modelVersionForId(modelId));
}

/**
 * P0-2 : bascule effective vers le landmarker du thread principal.
 *
 * Avant, le circuit breaker mettait `workerClient = null` et
 * `backendState = 'failed'` sans jamais charger le landmarker de repli :
 * `detect()` n'avait plus ni worker ni landmarker et renvoyait `null` à vie,
 * et les trois modes recevaient `ori-analysis-error` en pleine session.
 *
 * On garde une transition explicite worker → loading-main → main, et on
 * n'abandonne la session QUE si ce second chargement échoue à son tour.
 */
async function fallbackToMainThread(client, cause) {
  // P0-01/P0-02 : déverrouiller le scheduler AVANT tout fallback. Sans cet
  // endInference, un frame-error synchrone laisse inferenceInFlight=true et
  // bloque toute future inférence (deadlock). Idempotent si déjà libéré.
  try { scheduler.endInference(clockNow()); } catch { /* scheduler absent en test */ }
  // Une seule tentative par session : sans ce garde, chaque erreur relancerait
  // un chargement concurrent.
  if (mainFallbackTried) return;
  mainFallbackTried = true;

  preferMainThread = true;
  backendState = 'loading-main';
  setEngineStatus('loading');
  try { client?.stop(); } catch { /* worker déjà arrêté */ }
  workerClient = null;
  // Autoriser un nouveau chargement : loadPromise est le verrou anti-doublon.
  loadPromise = null;
  try {
    await loadModel();
  } catch (error) {
    backendState = 'failed';
    setEngineStatus('error');
    if (typeof document !== 'undefined') {
      document.dispatchEvent(new CustomEvent('ori-analysis-error', {
        detail: { error: error || cause }
      }));
    }
  }
}

/**
 * Charge le moteur de pose (Worker, sinon thread principal).
 *
 * CAM-10 : ne reste jamais pendante. Un chargement rendu périmé par
 * stopDetection() (caméra fermée, changement de modèle) arrête ce qu'il a
 * créé et se RÉSOUT à null — pas de rejet : les modes traiteraient un rejet
 * comme une panne et fermeraient la caméra de la session suivante.
 */
function loadModel(onProgress) {
  // P2.F : mémorise la promesse → jamais deux chargements concurrents.
  if (landmarker || workerClient) return Promise.resolve(landmarker || workerClient);
  if (loadPromise) return loadPromise;
  setEngineStatus('loading');
  if (onProgress) onProgress('Chargement du modèle…');
  // P2-6 : le modèle est choisi au chargement. Un changement de réglage doit
  // donc être suivi d'un stopDetection() pour forcer le rechargement — sinon
  // l'ancien modèle resterait en mémoire jusqu'à la fermeture de la caméra.
  const modelId = currentModelId();
  const modelUrl = MODELS[modelId] || MODELS.lite;
  const generation = loadGeneration;
  const superseded = () => generation !== loadGeneration;
  const promise = (async () => {
    try {
      // Essayer d'abord le worker vidéo. `preferMainThread` est levé après un
      // échec worker : on ne retente pas le worker dans la même session.
      if (!preferMainThread &&
          !(typeof window !== 'undefined' && window.__oriDev && window.__oriDisablePoseWorker)) {
        let client = null;
        try {
          client = new PoseWorkerClient({
            wasmUrl: VENDOR_BASE + 'wasm/',
            modelUrl: modelUrl,
            onResult: (data) => {
              // CAM-05 : résultat d'un client remplacé (repli, nouvelle session) → ignoré.
              if (workerClient !== client) return;
              // §6.1 : métriques worker — le round-trip (envoi → résultat) est
              // enregistré comme coût d'inférence (p50/p95), une seule à la fois.
              const arrival = clockNow();
              scheduler.endInference(arrival);
              // P0-1 : le worker a répondu → ce n'était qu'un décrochage.
              consecutiveTimeouts = 0;
              if (data.sentAt) scheduler.recordDuration(data.timestamp, arrival - data.sentAt);
              // P2 : antiflicker — PoseState garde la pose 400 ms (maxAgeMs).
              // Une absence isolée de landmarks (clignotement/off-frame) ne doit
              // pas effacer immédiatement la pose précédente. On invalide seulement
              // après 2 échecs consécutifs, sinon on garde l'ancienne pose.
              acceptPoseResult(data.landmarks, data.worldLandmarks, data.timestamp);
            },
            onError: (error, token) => {
              if (workerClient !== client) return;
              // P0-01/P0-02 : frame-error synchrone → le scheduler n'a pas été
              // libéré par onResult/onTimeout. On déverrouille immédiatement
              // avant tout circuit-breaker, sinon deadlock (inferenceInFlight=true).
              try { scheduler.endInference(clockNow()); } catch { /* scheduler absent en test */ }
              // Optionnel : tracer le token transmis par PoseWorkerClient
              if (token != null) {
                try { error.token = token; } catch { /* non critique */ }
              }
              // CAM-06 : Worker perdu (crash après ready) → plus aucune
              // réponse ne viendra : repli immédiat sur le thread principal.
              if (error?.fatal) {
                void fallbackToMainThread(client, error);
                return;
              }
              // P0.4 : circuit breaker — après 2 erreurs worker dans la
              // session, bascule vers le landmarker main-thread. La bascule
              // est désormais EFFECTIVE (voir fallbackToMainThread).
              workerErrorsInSession++;
              if (workerErrorsInSession >= 2) void fallbackToMainThread(client, error);
            },
            // P0-1 : le worker n'a pas répondu dans le délai. Libérer le
            // verrou d'inférence, sinon plus aucune frame n'est analysée.
            onTimeout: () => {
              if (workerClient !== client) return;
              scheduler.endInference(clockNow());
              // Un timeout isolé arrive sur mobile (le temps que le worker
              // chauffe) : on ne compte que les timeouts CONSÉCUTIFS. Un
              // résultat qui arrive remet le compteur à zéro.
              consecutiveTimeouts++;
              if (consecutiveTimeouts >= WORKER_TIMEOUT_BEFORE_FALLBACK) {
                void fallbackToMainThread(client, new Error('Le worker ne répond plus'));
              }
            }
          });
          pendingClient = client;
          await client.start();
          if (pendingClient === client) pendingClient = null;
          if (superseded()) {
            client.stop();
            return null;
          }
          workerClient = client;
          poseBackend = 'worker';
          backendState = 'worker';
          modelReady = true;
          markModelLoaded(modelId);
          setEngineStatus('ready');
          return client;
        } catch {
          if (pendingClient === client) pendingClient = null;
          // Démarrage interrompu par stopDetection() : pas de repli à lancer.
          if (superseded()) return null;
          /* fallback main thread pour navigateur ancien ou Worker bloqué */
        }
      }
      // SEC-01 : même garde réseau que dans le Worker, posée avant que
      // MediaPipe ne s'exécute sur le thread principal. Sans effet sur le
      // reste de l'application : elle ne refuse que les requêtes hors origine,
      // déjà interdites à la page par la CSP meta `connect-src 'self'`.
      installNetworkGuard(globalThis);
      // Fallback : landmarker principal
      const fileset = await FilesetResolver.forVisionTasks(VENDOR_BASE + 'wasm/');
      if (superseded()) return null;
      const options = (delegate) => ({
        baseOptions: {
          modelAssetPath: modelUrl,
          delegate
        },
        runningMode: 'VIDEO',
        numPoses: 1,
        minPoseDetectionConfidence: POSE_OPTIONS.minPoseDetectionConfidence,
        minPosePresenceConfidence: POSE_OPTIONS.minPosePresenceConfidence,
        minTrackingConfidence: POSE_OPTIONS.minTrackingConfidence
      });
      let created;
      try {
        created = await PoseLandmarker.createFromOptions(fileset, options('GPU'));
      } catch {
        if (superseded()) return null;
        created = await PoseLandmarker.createFromOptions(fileset, options('CPU'));
      }
      if (superseded()) {
        try { created?.close?.(); } catch { /* fermeture best effort */ }
        return null;
      }
      landmarker = created;
    } catch (cause) {
      if (superseded()) return null;
      landmarker = null;
      modelReady = false;
      backendState = 'failed';
      setEngineStatus('error');
      const error = new Error(cause?.message || 'Impossible de charger le modèle MediaPipe.');
      error.name = 'MediaPipeError';
      error.code = 'ERR_MEDIAPIPE';
      error.cause = cause;
      throw error;
    }
    modelReady = true;
    poseBackend = 'main';
    backendState = 'main';
    markModelLoaded(modelId);
    setEngineStatus('ready');
    return landmarker;
  })();
  loadPromise = promise;
  // En cas d'échec, on permet une retentative au prochain appel
  promise.catch(() => { if (loadPromise === promise) loadPromise = null; });
  return promise;
}

function detect(timestamp) {
  // P0-2 : pendant le repli worker → main, aucun backend n'est prêt : le
  // chargement main-thread est en cours (fallbackToMainThread), on attend.
  if (backendState === 'loading-main') return null;
  if (backendState === 'failed' && !landmarker && !workerClient) {
    setEngineStatus('error');
    return null;
  }
  if (!landmarker || !video.videoWidth) {
    if (workerClient) return detectWithWorker(timestamp);
    if (!landmarker) setEngineStatus('inactive');
    return null;
  }
  if (workerClient) return detectWithWorker(timestamp);
  // §6.1 : une seule inférence active, cap ~24 Hz. Si non autorisé → dernière pose.
  const now = timestamp ?? clockNow();
  if (!scheduler.canInfer(now)) {
    if (scheduler.inferenceInFlight) return null; // inférence en cours → pas de résultat ce tick
    return consumePose(now);
  }
  const inferStart = clockNow();
  let res;
  try {
    res = landmarker.detectForVideo(video, now);
  } catch (error) {
    setEngineStatus('error');
    if (typeof document !== 'undefined') {
      document.dispatchEvent(new CustomEvent('ori-analysis-error', { detail: { error } }));
    }
    return null;
  } finally {
    scheduler.endInference(clockNow());
    scheduler.recordDuration(now, clockNow() - inferStart);
  }
  acceptPoseResult(res?.landmarks?.[0], res?.worldLandmarks?.[0], now);
  const fresh = consumePose(now);
  setEngineStatus(fresh ? 'ready' : 'inactive');
  return fresh;
}

document.addEventListener('ori-camera-closed', stopDetection);
// CAM-08 / CAM-19 : après une interruption caméra (mute iOS, piste
// relancée), la dernière pose date d'avant la coupure et une inférence a pu
// rester « en vol » : on repart d'un état propre. Remplace l'écoute morte
// `ori-pose-reset`, qu'aucun module n'émettait.
document.addEventListener('ori-camera-recovered', resetPoseTracking);
// P2-6 : le réglage « Qualité d'analyse » change de modèle. Il faut décharger
// le landmarker courant, sinon l'ancien modèle resterait en mémoire jusqu'à
// la fermeture de la caméra et le réglage semblerait sans effet.
document.addEventListener('ori-pose-model-changed', () => stopDetection());

/* ---------- Signal fa'arapu (hanches) ---------- */

/**
 * Signal fa'arapu + tests de cadrage.
 *
 * P0-1 (cause C1 de l'audit) : `view` est le rectangle de la source
 * RÉELLEMENT montré à l'écran (voir visibleSourceRect / currentVisibleView).
 * Tous les tests de cadrage s'y rapportent désormais. Avant, ils étaient
 * calculés sur l'image source entière alors que `object-fit: cover` en rognait
 * 18 à 40 % : l'application jugeait bonne une position que l'utilisateur
 * voyait coupée, et le guidage (« recule-toi ») portait sur une zone
 * invisible. `view` null → comportement historique (source entière).
 *
 * P1-4 : renvoie aussi la taille du corps (`bodyFrac`, `bodyPx`). Le sujet
 * doit occuper suffisamment de pixels : après redimensionnement vers
 * l'entrée 224×224 du détecteur, un corps trop petit fait s'effondrer
 * `visibility` et rend l'amplitude de calibration inexploitable.
 */
// CAM-15 : visibilité minimale d'un repère de cadrage (nez, chevilles).
const FRAMING_MIN_VISIBILITY = 0.5;

function buildSignal(lm, wlm, view = null) {
  const required = [11, 12, 23, 24, 25, 26];
  if (!Array.isArray(lm) || required.some((i) => {
    const p = lm[i];
    return !p || !Number.isFinite(p.x) || !Number.isFinite(p.y);
  })) return null;
  const sl = lm[11], sr = lm[12], hl = lm[23], hr = lm[24], kl = lm[25], kr = lm[26];
  const ms = { x: (sl.x + sr.x) / 2, y: (sl.y + sr.y) / 2 };
  const mh = { x: (hl.x + hr.x) / 2, y: (hl.y + hr.y) / 2 };
  const torso = Math.hypot(ms.x - mh.x, ms.y - mh.y) || 1e-3;
  const shw = Math.abs(sl.x - sr.x) || 1e-3;
  const hipw = Math.abs(hl.x - hr.x);
  const signalA = (mh.x - ms.x) / torso;
  const signalB = hipw / shw;
  const vis = [sl, sr, hl, hr, kl, kr].map((p) => p.visibility ?? 1);
  const visMin = Math.min(...vis);
  const visAvg = vis.reduce((s, x) => s + x, 0) / vis.length;

  // Cadre de référence des tests : la zone visible, ou la source entière.
  const b = (view && Number.isFinite(view.x0) && Number.isFinite(view.x1) &&
             Number.isFinite(view.y0) && Number.isFinite(view.y1))
    ? { x0: view.x0, y0: view.y0, x1: view.x1, y1: view.y1 }
    : { x0: 0, y0: 0, x1: 1, y1: 1 };
  const spanX = b.x1 - b.x0;
  const spanY = b.y1 - b.y0;
  const m = 0.02; // marge de sécurité contre les bords

  // Cadrage analytique : épaules/hanches/genoux nécessaires au comptage,
  // jugés dans ce que l'utilisateur voit.
  const inFrame = [sl, sr, hl, hr, kl, kr].every(
    (p) => p.x > b.x0 + m && p.x < b.x1 - m && p.y > b.y0 + m && p.y < b.y1 - m
  );

  // Cadrage complet « pieds à la tête », proportionnel à la zone visible :
  // nez dans les 18 % du haut de la zone vue, une cheville dans les 25 % du
  // bas. Tolérance temporelle appliquée par l'appelant.
  // CAM-15 : MediaPipe extrapole toujours les 33 points, même hors champ :
  // une cheville coupée par le bas de l'écran revient avec des coordonnées
  // plausibles mais une visibilité faible. Nez et chevilles ne comptent donc
  // pour le cadrage et la taille que s'ils sont finis ET assez visibles.
  const usable = (p) => Boolean(p && Number.isFinite(p.x) && Number.isFinite(p.y) &&
    (p.visibility ?? 1) >= FRAMING_MIN_VISIBILITY);
  const nose = usable(lm[0]) ? lm[0] : null;
  const la = usable(lm[27]) ? lm[27] : null;
  const ra = usable(lm[28]) ? lm[28] : null;
  const noseTop = b.y0 + 0.18 * spanY;
  const ankleBottom = b.y1 - 0.25 * spanY;
  // Le point doit être DANS la zone visible (b.y0 ≤ y ≤ b.y1) et pas seulement
  // au-delà du seuil : sans ces bornes, une tête dépassant au-dessus de
  // l'écran ou des pieds coupés en bas étaient comptés comme bien cadrés.
  const noseVisible = Boolean(nose && nose.y >= b.y0 && nose.y < noseTop &&
    nose.x > b.x0 + 0.1 * spanX && nose.x < b.x1 - 0.1 * spanX);
  const ankleVisible = Boolean(
    (la && la.y > ankleBottom && la.y <= b.y1 &&
      la.x > b.x0 + 0.05 * spanX && la.x < b.x1 - 0.05 * spanX) ||
    (ra && ra.y > ankleBottom && ra.y <= b.y1 &&
      ra.x > b.x0 + 0.05 * spanX && ra.x < b.x1 - 0.05 * spanX)
  );
  const fullBodyFramed = noseVisible && ankleVisible;

  // P1-04 : hauteur du corps normalisée par la hauteur visible visibleSourceRect.spanY (FPS-indépendant, cover-crop)
  // bodyFrac est en coordonnées source 0..1 ; on le rapporte à la hauteur visible spanY pour éviter
  // de sous-estimer la taille quand object-fit:cover rogne 20-40% de la source
  // visibleSourceRect.spanY = boxHeight / drawHeight = y1 - y0 de la view
  // CAM-15 : sans nez fiable, le haut du corps est borné par les épaules ;
  // sans cheville fiable, le bas l'est par les genoux (toujours requis et
  // finis) — estimation volontairement prudente : elle sous-estime la taille
  // au lieu de la gonfler avec des points extrapolés hors champ.
  const bodyTop = Math.min(nose ? nose.y : Infinity, sl.y, sr.y);
  const ankleYs = [la, ra].filter(Boolean).map((p) => p.y);
  const bodyBottom = ankleYs.length ? Math.max(...ankleYs) : Math.max(kl.y, kr.y);
  const bodyFrac = Math.max(0, Math.min(1, bodyBottom - bodyTop));
  const sourceHeightPx = video.videoHeight || 0;
  const spanYNorm = spanY > 1e-6 ? spanY : 1; // équivalent à visibleSourceRect.spanY
  // normalisation : fraction visible = bodyFrac / spanY, puis en pixels source visibles
  const bodyPx = (bodyFrac / spanYNorm) * sourceHeightPx;

  let deg = 0;
  if (wlm?.[23] && wlm?.[24] && Number.isFinite(wlm[23].x) && Number.isFinite(wlm[24].x)) {
    const a = wlm[23], b = wlm[24];
    deg = Math.atan2(Math.abs(a.z - b.z), Math.max(Math.abs(a.x - b.x), 1e-4)) * 180 / Math.PI;
  }

  return { signalA, signalB, visMin, visAvg, inFrame, fullBodyFramed, deg, bodyFrac, bodyPx };
}

export {
  loadModel, detect, buildSignal, stopDetection, backendState
};
