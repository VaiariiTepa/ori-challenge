/* ============================================================
   ORI-CHALLENGE — COLLECTE DU DIAGNOSTIC (L8)
   Lit l'état courant de la caméra, du moteur et de la PWA, sans demander
   la caméra, sans timer ni requête réseau, puis délègue la minimisation à
   buildDiagnostic() (liste blanche). Rien n'est stocké ni envoyé : le JSON
   n'existe que dans l'aperçu, la copie ou le fichier local de l'utilisateur.
   ============================================================ */

import { buildDiagnostic } from './diagnostic.js';
import { video, getCameraState, currentVisibleView, estimateLightLevel } from './video.js';
import { scheduler } from './pose-scheduler.js';
import { backendState, counter, poseAgeMs, loadedModel } from './modes.js';
import { getSettings } from './storage.js';
import { queryOfflineStatus } from './pwa.js';

function liveTrack() {
  const tracks = video.srcObject?.getVideoTracks?.() || [];
  return tracks.find((track) => track.readyState === 'live') || null;
}

function trackSettings(track) {
  if (!track || typeof track.getSettings !== 'function') return {};
  try { return track.getSettings() || {}; } catch { return {}; }
}

function matches(query) {
  try { return Boolean(window.matchMedia?.(query).matches); } catch { return null; }
}

function cameraInput() {
  const track = liveTrack();
  const cam = getCameraState();
  const settings = trackSettings(track);
  const view = track ? currentVisibleView() : null;
  let light = null;
  if (view) { try { light = estimateLightLevel(view); } catch { light = null; } }
  return {
    active: Boolean(track),
    facing: settings.facingMode || cam.facing,
    fit: cam.fit,
    width: track ? cam.videoWidth : null,
    height: track ? cam.videoHeight : null,
    frameRate: settings.frameRate,
    resizeMode: settings.resizeMode,
    visibleHeightPct: view ? (view.y1 - view.y0) * 100 : null,
    lightLow: light ? light.mean < 35 : null
  };
}

function engineInput() {
  const thermal = scheduler.getThermalState();
  const sampled = scheduler.sampleCount() > 0;
  const percentiles = sampled ? scheduler.durationPercentiles() : {};
  return {
    backend: backendState,
    targetHz: thermal.targetHz,
    inferenceHz: sampled ? scheduler.inferFps(performance.now()) : null,
    inferenceMsP50: percentiles.p50,
    inferenceMsP95: percentiles.p95,
    throttled: thermal.throttled,
    poseAgeMs: poseAgeMs(),
    rejectedFrames: scheduler.rejectedSamples,
    counterRejects: counter.rejected ? { ...counter.rejected } : {}
  };
}

export async function collectDiagnosticInput() {
  const status = await queryOfflineStatus();
  const settings = getSettings();
  return {
    appVersion: document.querySelector('meta[name="application-version"]')?.content,
    camera: cameraInput(),
    modelRequested: settings.poseModel === 'full' ? 'full' : 'lite',
    modelLoaded: loadedModel(),
    engine: engineInput(),
    environment: {
      secureContext: window.isSecureContext === true,
      serviceWorkerControlled: Boolean(navigator.serviceWorker?.controller),
      offlineShellReady: status && !status.unavailable ? status.shellReady === true : null,
      offlineFullModelReady: status && !status.unavailable ? status.fullReady === true : null,
      standalone: matches('(display-mode: standalone)') || navigator.standalone === true,
      reducedMotion: document.documentElement.dataset.motion === 'reduced'
        || matches('(prefers-reduced-motion: reduce)') === true
    }
  };
}

/** Diagnostic v1 prêt à afficher (JSON indenté) et son objet. */
export async function prepareDiagnostic() {
  const data = buildDiagnostic(await collectDiagnosticInput());
  return { data, text: JSON.stringify(data, null, 2) };
}

export default { collectDiagnosticInput, prepareDiagnostic };
