/* Pause commune des sessions : arrière-plan, paysage, interruption caméra
   et confirmation d'abandon. Les causes se recouvrent sans compter deux
   fois leur durée et sans reprendre le média avant la dernière levée.

   Lot C (audit 2026-10-29) :
   - CAM-03 : reprise protégée contre la ré-entrance (double tap sur
     « Reprendre » = deux openCamera concurrents) ; le bouton est désactivé
     pendant la reprise ; un abandon pendant la reprise est respecté. Le
     bouton « Abandonner » transmet une raison explicite (et non le
     MouseEvent du clic).
   - CAM-08 : ce module possède le dialogue #camera-failure. Une interruption
     par « mute » (iOS) ne l'ouvre qu'en session active et hors pause de
     visibilité ; il est refermé quand la session devient inactive, quand
     l'application passe en arrière-plan (la reprise rouvre la caméra) et à
     la récupération (`ori-camera-recovered`, émis par video.js à l'unmute). */

import { video, openCamera, pauseRec, resumeRec } from './video.js';
import { pauseAudio, resumeAudio } from './audio.js';
import { resumeCameraAfterInterruption } from './camera-controller.js';
import { openModal, closeModal } from './modal.js';

let active = false;
let paused = false; // interruption caméra ou visibilité
let held = false;   // confirmation d'abandon, pouvant recouvrir une interruption
let hiddenAt = 0;
let pauseReason = null; // 'visibility' | 'camera' ; une seule durée, même si les causes se succèdent
let pauseRevision = 0; // les reprises asynchrones d'une pause périmée n'agissent plus
let resuming = false; // CAM-03 : reprise en cours (anti ré-entrance)
// P0-A : mémorise le flux avant coupure stricte (vie privée — voyant éteint)
let wasStreamBeforePause = null;

const $ = (selector) => document.querySelector(selector);
const clockNow = () => performance.now();

function setOverlay(visible) {
  const overlay = $('#visibility-pause');
  if (!overlay) return;
  overlay.classList.toggle('hidden', !visible);
  overlay.setAttribute('aria-hidden', String(!visible));
  if (visible) $('#visibility-resume')?.focus();
  if (visible) openModal(overlay, { initialFocus: '#visibility-resume', onEscape: () => abandonFromVisibility('escape') });
  else closeModal(overlay);
}

function isCameraFailureVisible() {
  const overlay = $('#camera-failure');
  return Boolean(overlay && !overlay.classList.contains('hidden'));
}

function setCameraFailure(visible) {
  const overlay = $('#camera-failure');
  if (!overlay) return;
  if (!visible && !isCameraFailureVisible()) return; // déjà fermé : ne pas toucher au focus
  overlay.classList.toggle('hidden', !visible);
  overlay.setAttribute('aria-hidden', String(!visible));
  if (visible) openModal(overlay, { initialFocus: '#camera-retry', onEscape: () => abandonCamera('escape') });
  else closeModal(overlay);
}

function abandonCamera(reason = 'user') {
  pauseRevision++;
  paused = false;
  held = false;
  hiddenAt = 0;
  pauseReason = null;
  setCameraFailure(false);
  document.dispatchEvent(new CustomEvent('ori-visibility-abort', { detail: { reason: `camera-${reason}` } }));
}

function setTrackEnabled(enabled) {
  try {
    video.srcObject?.getVideoTracks?.().forEach((track) => { track.enabled = enabled; });
  } catch { /* certains navigateurs exposent une piste non modifiable */ }
}

function stopStream(target) {
  try { target?.getTracks?.().forEach((track) => { try { track.stop(); } catch {} }); } catch { /* ignore */ }
}

function setResumeBusy(busy) {
  resuming = busy;
  const button = $('#visibility-resume');
  if (!button) return;
  button.disabled = busy;
  if (busy) button.setAttribute('aria-busy', 'true');
  else button.removeAttribute('aria-busy');
}

function beginPause() {
  if (paused || held) return;
  hiddenAt = clockNow();
  pauseRec();
  pauseAudio();
}

function pauseForVisibility() {
  if (!active || (paused && pauseReason === 'visibility')) return;
  beginPause();
  paused = true;
  pauseReason = 'visibility';
  pauseRevision++;
  // P0-A : politique stricte vie privée — le voyant ne doit PAS rester allumé en arrière-plan.
  // Ancien code ne faisait que `track.enabled=false + video.pause()` → flux toujours vivant, voyant allumé.
  // On stocke wasStreamBeforePause = video.srcObject puis on coupe totalement le flux via stopStream
  // et on détache srcObject. À la reprise, on recréera via openCamera si besoin.
  wasStreamBeforePause = video.srcObject;
  try { stopStream(video.srcObject); } catch { /* ignore */ }
  try { video.srcObject = null; } catch { /* ignore */ }
  try { video.pause(); } catch { /* ignore */ }
  // CAM-08 : la reprise rouvre la caméra elle-même ; un dialogue « caméra
  // interrompue » resté ouvert se superposerait à celui de la pause.
  setCameraFailure(false);
}

function pauseForCamera() {
  if (!active || paused) return;
  beginPause();
  paused = true;
  pauseReason = 'camera';
  pauseRevision++;
}

/** Une interruption caméra et un passage en arrière-plan partagent la même
 * horloge. Une récupération matérielle ne lève jamais une pause volontaire
 * de visibilité ; la durée inclut tout le temps de réouverture du flux. */
function finishPause(reason) {
  if (!active || !paused || pauseReason !== reason) return;
  paused = false;
  pauseReason = null;
  pauseRevision++;
  wasStreamBeforePause = null;
  setOverlay(false);
  if (!held) finishAllPauses(reason);
}

/** Exclure l'union des pauses, jamais additionner leurs chevauchements.
 * Le run, le compteur, le countdown et l'enregistrement reprennent ensemble
 * seulement après levée de TOUTES les causes de suspension. */
function finishAllPauses(reason) {
  const delta = Math.max(0, clockNow() - hiddenAt);
  hiddenAt = 0;
  resumeRec();
  resumeAudio();
  document.dispatchEvent(new CustomEvent('ori-visibility-resumed', { detail: { delta, reason } }));
}

function holdForConfirmation(value) {
  if (!active || held === value) return;
  if (value) {
    beginPause();
    held = true;
  } else {
    held = false;
    if (!paused) finishAllPauses('confirmation');
  }
}

async function resumeFromVisibility() {
  // CAM-03 : un second appel pendant la reprise (double tap) est ignoré.
  if (!active || !paused || pauseReason !== 'visibility' || resuming) return;
  setResumeBusy(true);
  try {
    await resumeCamera();
  } finally {
    setResumeBusy(false);
  }
}

async function resumeCamera() {
  // Vrai tant que la session attend toujours cette reprise (pas d'abandon
  // ni de désactivation pendant les attentes ci-dessous).
  const revision = pauseRevision;
  const stillPaused = () => active && paused && pauseReason === 'visibility' && pauseRevision === revision;
  // Si le flux a été coupé pour vie privée (wasStreamBeforePause mémorisé), le recréer via openCamera
  if (!video.srcObject && wasStreamBeforePause) {
    let result = null;
    try {
      let hints = {};
      try {
        const track = wasStreamBeforePause.getVideoTracks?.()[0];
        const settings = track?.getSettings?.() || {};
        if (settings.deviceId) hints.deviceId = settings.deviceId;
        if (settings.facingMode === 'user' || settings.facingMode === 'environment') hints.facing = settings.facingMode;
      } catch { /* hints facultatifs */ }
      result = await openCamera(hints);
    } catch { /* échec reprise caméra */ }
    if (!stillPaused()) return;     // abandonnée pendant l'ouverture
    if (result?.cancelled) return;  // I2 : caméra fermée ailleurs (session quittée)
    if (!video.srcObject) {
      abandonFromVisibility('resume-failed');
      return;
    }
  } else {
    setTrackEnabled(true);
    const cameraOk = await resumeCameraAfterInterruption();
    if (!stillPaused()) return;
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
    if (!stillPaused()) return;
  }
  // Durée de pause mesurée à la reprise effective : le temps passé à rouvrir
  // la caméra fait partie de la pause (le watchdog et la boucle étaient gelés).
  finishPause('visibility');
}

function abandonFromVisibility(reason = 'user') {
  if (!active || !paused) return;
  paused = false;
  held = false;
  hiddenAt = 0;
  pauseReason = null;
  pauseRevision++;
  wasStreamBeforePause = null;
  setOverlay(false);
  // CAM-03 : la raison est toujours une chaîne (jamais un objet événement).
  const why = typeof reason === 'string' && reason ? reason : 'user';
  document.dispatchEvent(new CustomEvent('ori-visibility-abort', { detail: { reason: why } }));
}

function setVisibilityActive(value) {
  active = Boolean(value);
  if (!active) {
    pauseRevision++;
    paused = false;
    held = false;
    hiddenAt = 0;
    pauseReason = null;
    wasStreamBeforePause = null;
    setOverlay(false);
    // CAM-08 : plus de session → plus de dialogue « caméra interrompue ».
    setCameraFailure(false);
  }
}

function isVisibilityPaused() {
  return paused || held;
}

// Exposé uniquement en mode développement (window.__oriDev = true) pour les tests E2E.
if (typeof window !== 'undefined' && window.__oriDev) {
  window.__visibilityPause = { setVisibilityActive, isVisibilityPaused };
}

if (typeof document !== 'undefined') {
  // Une seule horloge pour les trois modes, y compris une confirmation
  // ouverte avant une interruption caméra ou un passage en arrière-plan.
  document.addEventListener('ori-session-hold', (event) => holdForConfirmation(Boolean(event.detail?.held)));
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') pauseForVisibility();
    else if (document.visibilityState === 'visible' && active && paused && pauseReason === 'visibility') setOverlay(true);
  });
  $('#visibility-resume')?.addEventListener('click', () => { void resumeFromVisibility(); });
  $('#visibility-abandon')?.addEventListener('click', () => abandonFromVisibility('user'));
  document.addEventListener('ori-camera-interrupted', (event) => {
    // Pendant la pause de visibilité, c'est nous qui avons coupé le flux et
    // la reprise le rouvrira : rien à signaler.
    if (paused && pauseReason === 'visibility') return;
    // CAM-08 : un mute (interruption iOS) hors session n'appelle aucune action.
    if (event?.detail?.reason === 'muted' && !active) return;
    pauseForCamera();
    setCameraFailure(true);
  });
  // CAM-08 : récupération (unmute iOS, ou « Réessayer » réussi) → le dialogue
  // n'a plus d'objet ; relancer la lecture si le navigateur l'a suspendue.
  document.addEventListener('ori-camera-recovered', async () => {
    if (pauseReason === 'visibility') return;
    const revision = pauseRevision;
    try {
      if (video.srcObject && video.paused) {
        const play = video.play();
        if (play?.then) await play;
      }
    } catch { return; } // rester en pause si la lecture réelle n'a pas repris
    if (revision !== pauseRevision) return;
    setCameraFailure(false);
    finishPause('camera');
  });
  $('#camera-abandon')?.addEventListener('click', () => abandonCamera('abandon'));
  $('#camera-retry')?.addEventListener('click', async () => {
    const button = $('#camera-retry');
    if (button?.disabled) return;
    if (button) button.disabled = true;
    const revision = pauseRevision;
    // CAM-07 : après un flip raté, il n'y a plus de flux du tout → rouvrir.
    const ok = await resumeCameraAfterInterruption({ reopenIfMissing: true });
    if (button) button.disabled = false;
    if (revision !== pauseRevision || !isCameraFailureVisible()) return;
    if (!ok) {
      abandonCamera('retry-failed');
      return;
    }
    setCameraFailure(false);
    document.dispatchEvent(new CustomEvent('ori-camera-recovered', { detail: { reason: 'retry' } }));
  });
  // P1.3 — Pause paysage : si l'appareil passe en pendant un run actif,
  // on met en pause l'inférence et on propose la reprise en portrait.
  window.addEventListener('orientationchange', () => {
    const isLandscape = window.matchMedia('(orientation: landscape)').matches;
    if (isLandscape && active && pauseReason !== 'visibility') {
      pauseForVisibility();
      setOverlay(true);
    }
  });
}

export { setVisibilityActive, isVisibilityPaused };
