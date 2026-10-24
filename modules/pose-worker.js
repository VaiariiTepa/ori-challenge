/* Worker MediaPipe : l'inférence vidéo ne bloque plus le thread de l'interface.
   Version du runtime à garder alignée sur modules/modes.js : l'import statique
   ne peut pas être interpolé, donc le chemin est en dur dans les deux fichiers. */
import { FilesetResolver, PoseLandmarker } from '../vendor/mediapipe/1.0.1/vision_bundle.mjs';

let landmarker = null;

async function init({ wasmUrl, modelUrl }) {
  const fileset = await FilesetResolver.forVisionTasks(wasmUrl);
  try {
    landmarker = await PoseLandmarker.createFromOptions(fileset, {
      baseOptions: { modelAssetPath: modelUrl, delegate: 'GPU' },
      runningMode: 'VIDEO', numPoses: 1,
      minPoseDetectionConfidence: 0.55,
      minPosePresenceConfidence: 0.55,
      minTrackingConfidence: 0.45
    });
  } catch {
    landmarker = await PoseLandmarker.createFromOptions(fileset, {
      baseOptions: { modelAssetPath: modelUrl, delegate: 'CPU' },
      runningMode: 'VIDEO', numPoses: 1,
      minPoseDetectionConfidence: 0.55,
      minPosePresenceConfidence: 0.55,
      minTrackingConfidence: 0.45
    });
  }
}

self.onmessage = async (event) => {
  const data = event.data || {};
  if (data.type === 'init') {
    try {
      await init(data);
      self.postMessage({ type: 'ready' });
    } catch (error) {
      self.postMessage({ type: 'error', message: error?.message || 'Worker MediaPipe indisponible' });
    }
    return;
  }
  if (data.type === 'close') {
    try { landmarker?.close?.(); } catch { /* nettoyage best effort */ }
    landmarker = null;
    // ACK explicite : permet au client de relâcher le worker proprement
    // AVANT terminate(), sinon landmarker.close() n'est jamais atteint
    // (le message 'close' n'avait pas le temps d'être traité).
    self.postMessage({ type: 'closed' });
    return;
  }
  if (data.type !== 'frame') return;
  const bitmap = data.bitmap;
  try {
    if (!landmarker || !bitmap) return;
    const result = landmarker.detectForVideo(bitmap, data.timestamp);
    self.postMessage({
      type: 'result',
      token: data.token,
      timestamp: data.timestamp,
      landmarks: result?.landmarks?.[0] || null,
      worldLandmarks: result?.worldLandmarks?.[0] || null
    });
  } catch (error) {
    self.postMessage({ type: 'frame-error', token: data.token, message: error?.message || 'Erreur d’analyse vidéo' });
  } finally {
    try { bitmap?.close?.(); } catch { /* ImageBitmap déjà fermé */ }
  }
};
