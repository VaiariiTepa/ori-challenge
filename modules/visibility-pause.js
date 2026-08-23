/* Pause sûre d'une session quand l'application passe en arrière-plan
   OU quand l'appareil passe en paysage pendant un run actif. */

import { video, pauseRec, resumeRec, estimateLightLevel } from './video.js';
import { pauseAudio, resumeAudio } from './audio.js';
import { resumeCameraAfterInterruption } from './camera-controller.js';
import { openModal, closeModal } from './modal.js';

let active = false;
let paused = false;
let hiddenAt = 0;

const $ = (selector) => document.querySelector(selector);

function setOverlay(visible) {
  const overlay = $('#visibility-pause');
  if (!overlay) return;
  overlay.classList.toggle('hidden', !visible);
  overlay.setAttribute('aria-hidden', String(!visible));
  if (visible) $('#visibility-resume')?.focus();
  if (visible) openModal(overlay, { initialFocus: '#visibility-resume', onEscape: () => abandonFromVisibility('escape') });
  else closeModal(overlay);
}

function setCameraFailure(visible) {
  const overlay = $('#camera-failure');
  if (!overlay) return;
  overlay.classList.toggle('hidden', !visible);
  overlay.setAttribute('aria-hidden', String(!visible));
  if (visible) openModal(overlay, { initialFocus: '#camera-retry', onEscape: () => abandonCamera('escape') });
  else closeModal(overlay);
}

function abandonCamera(reason = 'user') {
  setCameraFailure(false);
  document.dispatchEvent(new CustomEvent('ori-visibility-abort', { detail: { reason: `camera-${reason}` } }));
}

function setTrackEnabled(enabled) {
  try {
    video.srcObject?.getVideoTracks?.().forEach((track) => { track.enabled = enabled; });
  } catch { /* certains navigateurs exposent une piste non modifiable */ }
}

function pauseForVisibility() {
  if (!active || paused) return;
  paused = true;
  hiddenAt = Date.now();
  setTrackEnabled(false);
  try { video.pause(); } catch { /* ignore */ }
  pauseRec();
  pauseAudio();
}

async function resumeFromVisibility() {
  if (!active || !paused) return;
  const delta = Math.max(0, Date.now() - hiddenAt);
  setTrackEnabled(true);
  const cameraOk = await resumeCameraAfterInterruption();
  if (!cameraOk) {
    abandonFromVisibility('resume-failed');
    return;
  }
  try {
    const play = video.play();
    if (play?.then) await play;
  } catch {
    abandonFromVisibility('resume-failed');
    return;
  }
  paused = false;
  hiddenAt = 0;
  resumeRec();
  resumeAudio();
  setOverlay(false);
  document.dispatchEvent(new CustomEvent('ori-visibility-resumed', { detail: { delta } }));
}

function abandonFromVisibility(reason = 'user') {
  if (!active || !paused) return;
  paused = false;
  hiddenAt = 0;
  setOverlay(false);
  document.dispatchEvent(new CustomEvent('ori-visibility-abort', { detail: { reason } }));
}

function setVisibilityActive(value) {
  active = Boolean(value);
  if (!active) {
    paused = false;
    hiddenAt = 0;
    setOverlay(false);
  }
}

function isVisibilityPaused() {
  return paused;
}

// Exposé uniquement en mode développement (window.__oriDev = true) pour les tests E2E.
if (typeof window !== 'undefined' && window.__oriDev) {
  window.__visibilityPause = { setVisibilityActive, isVisibilityPaused };
}

if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') pauseForVisibility();
    else if (document.visibilityState === 'visible' && active && paused) setOverlay(true);
  });
  $('#visibility-resume')?.addEventListener('click', resumeFromVisibility);
  $('#visibility-abandon')?.addEventListener('click', abandonFromVisibility);
  document.addEventListener('ori-camera-interrupted', () => setCameraFailure(true));
  $('#camera-abandon')?.addEventListener('click', () => abandonCamera('abandon'));
  $('#camera-retry')?.addEventListener('click', async () => {
    const button = $('#camera-retry');
    if (button) button.disabled = true;
    const ok = await resumeCameraAfterInterruption();
    if (button) button.disabled = false;
    if (!ok) {
      setCameraFailure(false);
      document.dispatchEvent(new CustomEvent('ori-visibility-abort', { detail: { reason: 'camera-retry-failed' } }));
      return;
    }
    setCameraFailure(false);
    document.dispatchEvent(new CustomEvent('ori-camera-recovered'));
  });
  // P1.3 — Pause paysage : si l'appareil passe en pendant un run actif,
  // on met en pause l'inférence et on propose la reprise en portrait.
  window.addEventListener('orientationchange', () => {
    const isLandscape = window.matchMedia('(orientation: landscape)').matches;
    if (isLandscape && active && !paused) {
      pauseForVisibility();
      setOverlay(true);
    }
  });
}

export { setVisibilityActive, isVisibilityPaused };
