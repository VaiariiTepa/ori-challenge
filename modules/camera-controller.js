/* Shared camera/calibration controller for Challenge, Rythmé and Fun. */

import {
  openCamera,
  closeCamera,
  nextCamera,
  cameraError,
  getCameraState,
  video
} from './video.js';

const INTRO_KEY = 'ori-camera-intro-seen';
let introPromise = null;

const CALIBRATION_STEPS = [
  'Place-toi à environ 2–3 m, des pieds à la tête visibles.',
  'Mets-toi face à une lumière régulière, sans contre-jour.',
  'Garde tout le corps dans le cadre et laisse un peu de marge.',
  'Fais 3 fa’arapu naturels, amples et réguliers.'
];

const $ = (selector) => document.querySelector(selector);

function hasSeenIntro() {
  try { return localStorage.getItem(INTRO_KEY) === '1'; } catch { return false; }
}

function markIntroSeen() {
  try { localStorage.setItem(INTRO_KEY, '1'); } catch { /* stockage indisponible */ }
}

function showCameraIntro() {
  if (hasSeenIntro()) return Promise.resolve(true);
  if (introPromise) return introPromise;
  const overlay = $('#camera-intro');
  if (!overlay) {
    markIntroSeen();
    return Promise.resolve(true);
  }
  overlay.classList.remove('hidden');
  overlay.setAttribute('aria-hidden', 'false');
  const accept = $('#camera-intro-accept');
  const cancel = $('#camera-intro-cancel');
  introPromise = new Promise((resolve) => {
    const finish = (ok) => {
      accept?.removeEventListener('click', onAccept);
      cancel?.removeEventListener('click', onCancel);
      overlay.classList.add('hidden');
      overlay.setAttribute('aria-hidden', 'true');
      introPromise = null;
      if (ok) markIntroSeen();
      resolve(ok);
    };
    const onAccept = () => finish(true);
    const onCancel = () => finish(false);
    accept?.addEventListener('click', onAccept, { once: true });
    cancel?.addEventListener('click', onCancel, { once: true });
  });
  return introPromise;
}

function renderCalibrationGuide() {
  const list = $('#cal-guide-list');
  if (!list || list.childElementCount) return;
  for (const step of CALIBRATION_STEPS) {
    const li = document.createElement('li');
    li.textContent = step;
    list.appendChild(li);
  }
}

function setEngineStatus(status, detail = '') {
  const labels = {
    loading: 'MediaPipe en préparation…',
    ready: 'MediaPipe prêt · détection active',
    inactive: 'MediaPipe prêt · détection inactive',
    error: 'MediaPipe indisponible'
  };
  document.querySelectorAll('#cal-engine-status, #run-engine-status').forEach((el) => {
    el.textContent = detail || labels[status] || status;
    el.dataset.state = status;
    el.classList.toggle('is-ready', status === 'ready');
    el.classList.toggle('is-error', status === 'error');
  });
}

async function open({ facing, onProgress } = {}) {
  const accepted = await showCameraIntro();
  if (!accepted) throw new DOMException('Demande caméra annulée.', 'NotAllowedError');
  renderCalibrationGuide();
  return openCamera({ facing: facing || getCameraState().facing || 'environment' });
}

async function flip() {
  return nextCamera();
}

async function withBusy(buttons, action) {
  const list = (Array.isArray(buttons) ? buttons : [buttons]).filter(Boolean);
  if (list.some((button) => button.disabled)) return undefined;
  list.forEach((button) => {
    button.disabled = true;
    button.setAttribute('aria-busy', 'true');
  });
  try {
    return await action();
  } finally {
    list.forEach((button) => {
      button.disabled = false;
      button.removeAttribute('aria-busy');
    });
  }
}

function formatError(error) {
  const info = cameraError(error);
  return `${info.title} — ${info.text}`;
}

async function resumeCameraAfterInterruption() {
  if (!video.srcObject) return;
  const track = video.srcObject.getVideoTracks?.()[0];
  if (track?.readyState === 'ended') {
    try {
      await openCamera({ deviceId: getCameraState().deviceId || undefined, facing: getCameraState().facing });
      return;
    } catch { /* le mode affichera son état d'erreur au prochain tick */ }
  }
  try {
    const play = video.play();
    if (play?.catch) await play.catch(() => {});
  } catch { /* reprise impossible sans interaction utilisateur */ }
}

if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void resumeCameraAfterInterruption();
  });
  window.addEventListener('pageshow', () => void resumeCameraAfterInterruption());
}

export {
  open,
  flip,
  setEngineStatus,
  withBusy
};
