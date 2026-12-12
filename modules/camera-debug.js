/* ============================================================
   ORI-CHALLENGE — CAMERA DEBUG (§6 de l'audit caméra)
   Overlay de diagnostic, activé par `?debug=camera` dans l'URL.

   Pourquoi : sans mesure, le diagnostic d'un problème de caméra reste de la
   spéculation. Cet écran affiche en direct tout ce qui permet de trancher
   entre les causes C1 (repère source vs visible), C2 (contraintes
   getUserMedia) et C3 (fit jamais recalculé) : dimensions de la source,
   dimensions de la boîte, fit appliqué, `resizeMode` réellement négocié,
   rectangle visible et pourcentage rogné, taille du sujet, qualité de pose
   et luminance.

   Aucune dépendance à un mode : lit l'état de la caméra directement.
   ============================================================ */

import {
  video, getCameraState, currentVisibleView, estimateLightLevel
} from './video.js';
import { scheduler } from './pose-scheduler.js';
import { backendState, counter, poseAgeMs } from './modes.js';

const REFRESH_MS = 400; // 2,5 Hz : lisible à l'œil, coût négligeable

let panel = null;
let timer = null;

function trackSettings() {
  const track = video.srcObject?.getVideoTracks?.()[0];
  if (!track || typeof track.getSettings !== 'function') return {};
  try { return track.getSettings() || {}; } catch { return {}; }
}

function trackCapabilities() {
  const track = video.srcObject?.getVideoTracks?.()[0];
  if (!track || typeof track.getCapabilities !== 'function') return {};
  try { return track.getCapabilities() || {}; } catch { return {}; }
}

function pct(value) {
  return `${(value * 100).toFixed(0)}%`;
}

function row(label, value, alert = false) {
  const wrapper = document.createElement('div');
  wrapper.className = `dbg-row${alert ? ' dbg-alert' : ''}`;
  const key = document.createElement('span');
  key.className = 'dbg-k';
  key.textContent = label;
  const content = document.createElement('span');
  content.className = 'dbg-v';
  content.textContent = String(value ?? '');
  wrapper.append(key, content);
  return wrapper;
}

/** Construit le contenu de l'overlay à partir de l'état courant. */
export function debugSnapshot() {
  const cam = getCameraState();
  const settings = trackSettings();
  const caps = trackCapabilities();
  const view = currentVisibleView();
  const light = estimateLightLevel(view);
  const thermal = scheduler.getThermalState();
  const age = poseAgeMs();
  const netPx = view ? 224 * (view.y1 - view.y0) : 0;

  return {
    source: `${cam.videoWidth}×${cam.videoHeight}`,
    sourceRatio: cam.videoWidth > 0 ? (cam.videoWidth / cam.videoHeight).toFixed(3) : '—',
    box: view
      ? `${Math.round(view.boxWidth)}×${Math.round(view.boxHeight)} (ratio ${(view.boxWidth / view.boxHeight).toFixed(3)})`
      : '(boîte inconnue)',
    fit: cam.fit,
    resizeMode: settings.resizeMode || '(non négocié)',
    zoom: settings.zoom !== undefined ? String(settings.zoom) : '—',
    facing: settings.facingMode || cam.facing,
    frameRate: settings.frameRate ? `${settings.frameRate} ips` : '—',
    visible: view
      ? `x[${view.x0.toFixed(2)}, ${view.x1.toFixed(2)}] y[${view.y0.toFixed(2)}, ${view.y1.toFixed(2)}]`
      : '(géométrie inconnue)',
    croppedX: view ? view.croppedX : 0,
    croppedY: view ? view.croppedY : 0,
    netPx: Math.round(netPx),
    light: light ? `mean ${light.mean.toFixed(0)} · clip ${pct(light.clipped)} · contraste ${light.contrast.toFixed(0)}` : '—',
    lightLow: Boolean(light && light.mean < 35),
    backend: backendState,
    infer: `${thermal.avgInferenceMs} ms (p50/p95 ${scheduler.durationPercentiles().p50.toFixed(0)}/${scheduler.durationPercentiles().p95.toFixed(0)})`,
    hz: `${scheduler.inferFps(performance.now()).toFixed(1)} Hz mesurés / cible ${thermal.targetHz}${thermal.throttled ? ' (bridé)' : ''}`,
    poseAge: Number.isFinite(age) ? `${Math.round(age)} ms` : 'aucune pose',
    poseStale: age > 250,
    rejets: scheduler.rejectedSamples,
    // P1-2 : rejets du compteur fa'arapu (Counter.push) — distingue « le
    // passage était trop petit » (amplitude) de « venu trop tôt » (intervalle).
    rejetsCompteur: counter.rejected || { amplitude: 0, interval: 0 },
    compteur: counter.count,
    canZoom: Boolean(caps.zoom),
    canExposure: Boolean(caps.exposureCompensation || caps.exposureMode)
  };
}

function render() {
  if (!panel) return;
  const s = debugSnapshot();
  panel.replaceChildren();
  const title = document.createElement('div');
  title.className = 'dbg-title';
  title.textContent = 'CAMÉRA · diagnostic';
  panel.append(title);
  const rows = [
    ['source', `${s.source} (ratio ${s.sourceRatio})`],
    ['boîte écran', s.box],
    ['fit', s.fit],
    ['resizeMode', s.resizeMode, s.resizeMode === 'crop-and-scale'],
    ['zoom', s.zoom],
    ['facing / ips', `${s.facing} · ${s.frameRate}`],
    ['zone visible', s.visible],
    ['rogné', `${pct(s.croppedX)} L · ${pct(s.croppedY)} H`, s.croppedX > 0.15 || s.croppedY > 0.15],
    ['entrée réseau', `~${s.netPx} px utiles`],
    ['lumière', s.light, s.lightLow],
    ['backend', `${s.backend} · ${s.hz}`],
    ['inférence', s.infer],
    ['âge de pose', s.poseAge, s.poseStale],
    ['rejets', String(s.rejets)],
    ['compteur', `${s.compteur} tours · rejets amp ${s.rejetsCompteur.amplitude} / intervalle ${s.rejetsCompteur.interval}`],
    ['caps', `zoom:${s.canZoom ? 'o' : 'n'} exposition:${s.canExposure ? 'o' : 'n'}`]
  ];
  for (const [label, value, alert] of rows) panel.append(row(label, value, alert));
}

/** Active l'overlay. Idempotent. */
export function enableCameraDebug() {
  if (panel) return;
  panel = document.createElement('div');
  panel.id = 'camera-debug';
  panel.setAttribute('aria-hidden', 'true');
  document.body.appendChild(panel);
  render();
  timer = setInterval(render, REFRESH_MS);
}

/** Désactive l'overlay et libère le timer. */
export function disableCameraDebug() {
  if (timer) clearInterval(timer);
  timer = null;
  panel?.remove();
  panel = null;
}

/** Active l'overlay si l'URL contient ?debug=camera. */
export function maybeEnableCameraDebug() {
  try {
    const params = new URLSearchParams(window.location.search);
    if (params.get('debug') === 'camera') enableCameraDebug();
  } catch { /* URL indisponible */ }
}

export default { enableCameraDebug, disableCameraDebug, maybeEnableCameraDebug, debugSnapshot };
