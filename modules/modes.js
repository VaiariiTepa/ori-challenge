/* ============================================================
   ORI-CHALLENGE — MODES (Feature 2)
   Source : ROADMAP (module modes.js), skill on-device-pose-counting
   MediaPipe PoseLandmarker (lite, GPU/CPU), OneEuro filter,
   comptage fa'arapu (hystérésis + calibration adaptative),
   3 profils de vitesse, angle face/dos worldLandmarks.
   ============================================================ */

// MediaPipe tasks-vision 0.10.14 versionné LOCALEMENT (vendor/) : bundle ESM,
// WASM (SIMD + nosimd) et modèle .task précachés par le service worker →
// offline réel dès le premier lancement (voir vendor/README.md pour la
// provenance + sha256 et OFFLINE-STATUS.md).
import { FilesetResolver, PoseLandmarker } from '../vendor/mediapipe/0.10.14/vision_bundle.mjs';
import { video } from './video.js';
import { scheduler } from './pose-scheduler.js';
import { PoseState } from './pose-state.js';
import { PoseWorkerClient } from './pose-worker-client.js';
import { setEngineStatus } from './camera-controller.js';

// Base absolue dérivée d'import.meta.url : insensible au chemin de déploiement
// (résolue contre modules/modes.js, pas contre la page — un chemin relatif
// fourni à FilesetResolver serait résolu contre l'URL de la page et casserait
// l'app dès qu'elle n'est pas servie à la racine de l'origine).
const VENDOR_BASE = new URL('../vendor/mediapipe/0.10.14/', import.meta.url).href;
const MODEL_URL = VENDOR_BASE + 'pose_landmarker_lite.task';

// P2.3 — Seuils MediaPipe explicites centralisés. Ces valeurs sont testées
// pour des mouvements rapides (ori, danse tahitienne). Point de départ
// recommandé par la documentation MediaPipe, ajusté terrain.
export const POSE_OPTIONS = {
  minPoseDetectionConfidence: 0.55,
  minPosePresenceConfidence: 0.55,
  minTrackingConfidence: 0.45
};

/* ---------- Profils de vitesse (validés terrain) ---------- */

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

/* ---------- Counter (hystérésis + calibration adaptative) ---------- */

class Counter {
  constructor() {
    this.calAmp = 0.05;
    this.speed = 'standard';
    this.reset();
  }
  reset() {
    this.a = new OneEuro(1, 0.007);
    this.b = new OneEuro(1, 0.007);
    this.mean = [];
    this.buf = [];
    this.lp = null;
    this.lpT = null;
    this.armed = false;
    this.last = -1e9;
    this.cycles = [];
    this.marks = [];
    this.t0 = null;
    this.vis = [];
  }
  setCalibration(amp) {
    this.calAmp = Math.max(0.025, Math.min(0.16, amp));
  }
  push(t, sa, sb, vis, learning = false) {
    if (this.t0 === null) this.t0 = t;
    const raw = 0.72 * this.a.filter(sa, t) + 0.28 * this.b.filter(sb, t);
    this.mean.push({ t, raw });
    while (this.mean.length && t - this.mean[0].t > 550) this.mean.shift();
    const avg = this.mean.reduce((s, p) => s + p.raw, 0) / this.mean.length;
    const d = raw - avg;

    // Détrend (lowpass 2Hz → band-pass 2-12Hz)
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
    this.vis.push(vis);
    if (this.vis.length > 120) this.vis.shift();

    let hi = -1e9, lo = 1e9;
    for (const p of this.buf) {
      if (t - p.t > 1800) continue;
      hi = Math.max(hi, p.v);
      lo = Math.min(lo, p.v);
    }
    const p2p = hi - lo;
    const profile = speedProfiles[this.speed] || speedProfiles.standard;
    const adaptive = learning ? Math.max(0.006, p2p * 0.22) : Math.max(0.006, this.calAmp * profile.thresholdFactor);
    const minAmp = learning ? 0.025 : this.calAmp * profile.ampFactor;

    let hit = false;
    if (v < -adaptive) this.armed = true;
    if (this.armed && v > adaptive) {
      this.armed = false;
      if (t - this.last >= profile.minInterval && p2p >= minAmp) {
        const iv = this.cycles.length ? t - this.last : null;
        const prev = this.cycles.slice(-3).map((c) => c.iv).filter(Boolean);
        let reg = 1;
        if (prev.length) {
          const pm = prev.reduce((s, x) => s + x, 0) / prev.length;
          reg = Math.max(0, 1 - Math.abs(iv - pm) / pm);
        }
        const va = this.vis.reduce((s, x) => s + x, 0) / this.vis.length;
        const conf = Math.max(0, Math.min(1,
          0.42 * va + 0.34 * reg + 0.24 * Math.min(1, p2p / Math.max(this.calAmp, 0.04))
        ));
        this.cycles.push({ t, iv, amp: p2p, conf });
        this.marks.push(t);
        hit = true;
      }
      this.last = t;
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
      for (let j = i; j >= 0 && c[i].t - c[j].t <= 3000; j--) n++;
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
      conf: c.length ? c.reduce((s, x) => s + x.conf, 0) / c.length : 0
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
const poseState = new PoseState({ maxAgeMs: 400 });
let poseBackend = 'none';
let loadPromise = null; // P2.F : une seule promesse de chargement (anti-concurrent)
// P0.4 : état backend explicite + circuit breaker pour fallback automatique.
let backendState = 'starting'; // 'starting' | 'worker' | 'main' | 'failed'
let workerErrorsInSession = 0; // compteur d'erreurs worker (circuit breaker)

function detectWithWorker(timestamp) {
  const now = timestamp ?? (performance && performance.now ? performance.now() : Date.now());
  // §6.1 : le cap Hz s'applique AUSSI au chemin worker. Sans lui,
  // createImageBitmap + postMessage partent à CHAQUE frame vidéo (~30 Hz+),
  // saturant le main thread (décodage bitmap) et le worker. canInfer limite à
  // target Hz (24) comme le chemin main thread et alimente les métriques
  // (rejets). endInference est appelé à l'arrivée du résultat (onResult) ou
  // immédiatement si l'envoi échoue (P0.3 correction).
  if (scheduler.canInfer(now)) {
    const result = workerClient?.request(video, now);
    // P0.3 : request() est async et retourne TOUJOURS une Promise (truthy).
    // Sans ce .then(), le scheduler reste verrouillé (inferenceInFlight=true)
    // si createImageBitmap échoue ou si le worker ferme entre-temps.
    if (result && typeof result.then === 'function') {
      result.then((sent) => {
        if (!sent) scheduler.endInference(now);
      }).catch(() => scheduler.endInference(now));
    }
  }
  const peeked = poseState.peek(now);
  if (peeked) {
    lastLandmarks = peeked.result.landmarks;
    lastWLandmarks = peeked.result.worldLandmarks || null;
    setEngineStatus('ready');
  }
  // cached est déterminé par le compteur de version de PoseState.peek : un
  // résultat n'est « cached » que s'il a déjà été consommé (pose ré-émise
  // sans nouvelle inférence), et non parce qu'il est plus ancien que le tick
  // courant — ce qui en mode worker est structurellement toujours le cas.
  return peeked ? { ...peeked.result, cached: peeked.cached } : null;
}

function stopDetection() {
  workerClient?.stop();
  workerClient = null;
  landmarker = null;
  // Reset du gate de chargement : sans ça, loadModel() retourne la promesse
  // résolue périmée, la 2e session démarre avec workerClient/landmarker=null
  // et detect() ne renvoie que null (« Analyse inactive »).
  loadPromise = null;
  lastLandmarks = null;
  lastWLandmarks = null;
  poseState.clear();
  scheduler.reset();
  poseBackend = 'none';
  backendState = 'starting';
  workerErrorsInSession = 0;
}

function loadModel(onProgress) {
  // P2.F : mémorise la promesse → jamais deux chargements concurrents.
  if (landmarker || workerClient) return Promise.resolve(landmarker || workerClient);
  if (loadPromise) return loadPromise;
  setEngineStatus('loading');
  if (onProgress) onProgress('Chargement du modèle…');
  loadPromise = (async () => {
    try {
      // Essayer d'abord le worker vidéo
      if (!(typeof window !== 'undefined' && window.__oriDev && window.__oriDisablePoseWorker)) {
        try {
          let client;
          client = new PoseWorkerClient({
            wasmUrl: VENDOR_BASE + 'wasm/',
            modelUrl: MODEL_URL,
            onResult: (data) => {
              // §6.1 : métriques worker — le round-trip (envoi → résultat) est
              // enregistré comme coût d'inférence (p50/p95), une seule à la fois.
              const arrival = performance && performance.now ? performance.now() : Date.now();
              scheduler.endInference(arrival);
              if (data.sentAt) scheduler.recordDuration(data.timestamp, arrival - data.sentAt);
              poseState.update({ landmarks: data.landmarks, worldLandmarks: data.worldLandmarks }, data.timestamp);
              lastLandmarks = data.landmarks || null;
              lastWLandmarks = data.worldLandmarks || null;
            },
            onError: (error) => {
              if (workerClient !== client) return;
              // P0.4 : circuit breaker — après 2 erreurs worker dans la session,
              // bascule automatiquement vers le landmarker main-thread.
              workerErrorsInSession++;
              if (workerErrorsInSession >= 2) {
                workerClient = null;
                loadPromise = null;
                backendState = 'failed';
                client.stop();
                setEngineStatus('error');
                document.dispatchEvent(new CustomEvent('ori-analysis-error', { detail: { error } }));
              }
            }
          });
          await client.start();
          workerClient = client;
          poseBackend = 'worker';
          backendState = 'worker';
          modelReady = true;
          setEngineStatus('ready');
          return client;
        } catch { /* fallback main thread pour navigateur ancien ou Worker bloqué */ }
      }
      // Fallback : landmarker principal
      const fileset = await FilesetResolver.forVisionTasks(VENDOR_BASE + 'wasm/');
      try {
        landmarker = await PoseLandmarker.createFromOptions(fileset, {
          baseOptions: {
            modelAssetPath: MODEL_URL,
            delegate: 'GPU'
          },
          runningMode: 'VIDEO',
          numPoses: 1,
          minPoseDetectionConfidence: POSE_OPTIONS.minPoseDetectionConfidence,
          minPosePresenceConfidence: POSE_OPTIONS.minPosePresenceConfidence,
          minTrackingConfidence: POSE_OPTIONS.minTrackingConfidence
        });
      } catch {
        landmarker = await PoseLandmarker.createFromOptions(fileset, {
          baseOptions: {
            modelAssetPath: MODEL_URL,
            delegate: 'CPU'
          },
          runningMode: 'VIDEO',
          numPoses: 1,
          minPoseDetectionConfidence: POSE_OPTIONS.minPoseDetectionConfidence,
          minPosePresenceConfidence: POSE_OPTIONS.minPosePresenceConfidence,
          minTrackingConfidence: POSE_OPTIONS.minTrackingConfidence
        });
      }
    } catch (cause) {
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
    setEngineStatus('ready');
    return landmarker;
  })();
  // En cas d'échec, on permet une retentative au prochain appel
  loadPromise.catch(() => { loadPromise = null; });
  return loadPromise;
}

function detect(timestamp) {
  // P0.4 : Si le worker est actif mais a échoué (circuit breaker), bascule
  // automatiquement vers le landmarker main-thread pendant la session.
  if (!landmarker && workerClient && backendState === 'failed') {
    workerClient = null;
    loadPromise = null;
    poseBackend = 'none';
    setEngineStatus('inactive');
    return null;
  }
  if (!landmarker || !video.videoWidth) {
    if (workerClient) return detectWithWorker(timestamp);
    if (!landmarker) setEngineStatus('inactive');
    return null;
  }
  if (workerClient) return detectWithWorker(timestamp);
  // §6.1 : une seule inférence active, cap ~24 Hz. Si non autorisé → dernière pose.
  const now = timestamp ?? (performance && performance.now ? performance.now() : Date.now());
  if (!scheduler.canInfer(now)) {
    if (scheduler.inferenceInFlight) return null; // inférence en cours → pas de résultat ce tick
    return lastLandmarks ? { landmarks: lastLandmarks, worldLandmarks: lastWLandmarks, cached: true } : null;
  }
  const inferStart = performance ? performance.now() : Date.now();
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
    scheduler.endInference(performance ? performance.now() : Date.now());
    scheduler.recordDuration(now, (performance ? performance.now() : Date.now()) - inferStart);
  }
  lastLandmarks = res?.landmarks?.[0] || null;
  lastWLandmarks = res?.worldLandmarks?.[0] || null;
  const result = { landmarks: lastLandmarks, worldLandmarks: lastWLandmarks };
  poseState.update(result, now);
  const fresh = poseState.get(now);
  setEngineStatus(fresh ? 'ready' : 'inactive');
  return fresh;
}

document.addEventListener('ori-camera-closed', stopDetection);
document.addEventListener('ori-pose-reset', () => {
  lastLandmarks = null;
  lastWLandmarks = null;
  poseState.clear();
  scheduler.reset();
});

/* ---------- Signal fa'arapu (hanches) ---------- */

function buildSignal(lm, wlm) {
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

  // Cadrage analytique : épaules/hanches/genoux nécessaires au comptage
  const inFrame = [sl, sr, hl, hr, kl, kr].every(
    (p) => p.x > 0.03 && p.x < 0.97 && p.y > 0.02 && p.y < 0.98
  );

  // Cadrage complet (nez + chevilles) pour garantir le "pieds à la tête"
  // Le nez (lm 0) doit être dans le haut 15%, au moins une cheville (lm 27/28)
  // dans le bas 20%. Tolérance temporelle appliquée par l'appelant.
  const nose = lm[0];
  const la = lm[27], ra = lm[28];
  const noseVisible = nose && nose.y < 0.18 && nose.x > 0.1 && nose.x < 0.9;
  const ankleVisible = (la && la.y > 0.75 && la.x > 0.05 && la.x < 0.95) ||
                       (ra && ra.y > 0.75 && ra.x > 0.05 && ra.x < 0.95);
  const fullBodyFramed = Boolean(noseVisible && ankleVisible);

  let deg = 0;
  if (wlm?.[23] && wlm?.[24] && Number.isFinite(wlm[23].x) && Number.isFinite(wlm[24].x)) {
    const a = wlm[23], b = wlm[24];
    deg = Math.atan2(Math.abs(a.z - b.z), Math.max(Math.abs(a.x - b.x), 1e-4)) * 180 / Math.PI;
  }

  return { signalA, signalB, visMin, visAvg, inFrame, fullBodyFramed, deg };
}

export {
  loadModel, detect, buildSignal, stopDetection, backendState
};
