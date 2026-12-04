/* Shared camera/calibration controller for Challenge, Rythmé and Fun. */

import {
  openCamera,
  closeCamera,
  nextCamera,
  cameraError,
  getCameraState,
  video,
  requestPortraitMode
} from './video.js';
import { openModal, closeModal } from './modal.js';
import { getSettings, getCalibration } from './storage.js';

const INTRO_KEY = 'ori-camera-intro-seen';
const CAMERA_PREFERENCE_KEY = 'ori-camera-preference';
const DEFAULT_CAMERA_PREFERENCE = 'auto';
let introPromise = null;

const CALIBRATION_STEPS = [
  'Ajuste ta distance pour que tout ton corps (pieds et tête) remplisse le cadre — sans distance fixe, fie-toi au guidage.',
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

function normalizeCameraPreference(value) {
  return ['auto', 'user', 'environment'].includes(value) ? value : DEFAULT_CAMERA_PREFERENCE;
}

function readCameraPreference() {
  try {
    return normalizeCameraPreference(localStorage.getItem(CAMERA_PREFERENCE_KEY));
  } catch {
    return DEFAULT_CAMERA_PREFERENCE;
  }
}

function saveCameraPreference(value) {
  try { localStorage.setItem(CAMERA_PREFERENCE_KEY, normalizeCameraPreference(value)); } catch { /* stockage indisponible */ }
}

function resolvePreferredFacing(preference = readCameraPreference()) {
  return normalizeCameraPreference(preference) === 'environment' ? 'environment' : 'user';
}

function renderCameraChoice(selected = readCameraPreference()) {
  const preference = normalizeCameraPreference(selected);
  document.querySelectorAll('[data-camera-preference]').forEach((button) => {
    const active = button.dataset.cameraPreference === preference;
    button.classList.toggle('is-selected', active);
    button.setAttribute('aria-pressed', String(active));
  });
  const status = $('#camera-choice-status');
  if (status) {
    status.textContent = preference === 'environment'
      ? 'Caméra arrière sélectionnée.'
      : preference === 'user'
        ? 'Caméra frontale sélectionnée.'
        : 'Automatique : caméra frontale privilégiée.';
  }
}

async function renderReadiness() {
  const settings = getSettings();
  const set = (id, text, ready) => {
    const el = $(`#${id}`);
    if (!el) return;
    el.textContent = `${ready ? '✓' : '◌'} ${text}`;
    el.classList.toggle('is-ready', ready);
  };
  set('ready-camera', 'Caméra à vérifier', false);
  set('ready-sound', settings.sound !== false ? 'Son activé' : 'Son coupé', settings.sound !== false);
  set('ready-calibration', getCalibration() ? 'Calibration enregistrée' : 'Calibration à faire', Boolean(getCalibration()));
  set('ready-battery', 'Batterie suffisante', true);
  try {
    if (navigator.getBattery) {
      const battery = await navigator.getBattery();
      const level = Math.round(battery.level * 100);
      set('ready-battery', battery.charging ? `Batterie en charge · ${level}%` : `Batterie · ${level}%`, battery.charging || level >= 20);
    }
  } catch { /* API facultative : l'indicateur reste neutre. */ }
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
  void renderReadiness();
  let selectedPreference = readCameraPreference();
  renderCameraChoice(selectedPreference);
  const accept = $('#camera-intro-accept');
  const cancel = $('#camera-intro-cancel');
  const choices = [...overlay.querySelectorAll('[data-camera-preference]')];
  introPromise = new Promise((resolve) => {
    const finish = (ok) => {
      accept?.removeEventListener('click', onAccept);
      cancel?.removeEventListener('click', onCancel);
      choices.forEach((choice) => choice.removeEventListener('click', onChoice));
      overlay.classList.add('hidden');
      overlay.setAttribute('aria-hidden', 'true');
      closeModal(overlay);
      introPromise = null;
      if (ok) {
        saveCameraPreference(selectedPreference);
        markIntroSeen();
      }
      resolve(ok);
    };
    const onAccept = () => {
      // Le clic « Continuer » est le meilleur moment pour demander le plein
      // écran : les navigateurs mobiles exigent souvent un geste utilisateur.
      void requestPortraitMode();
      finish(true);
    };
    const onCancel = () => finish(false);
    const onChoice = (event) => {
      selectedPreference = normalizeCameraPreference(event.currentTarget.dataset.cameraPreference);
      renderCameraChoice(selectedPreference);
    };
    accept?.addEventListener('click', onAccept, { once: true });
    cancel?.addEventListener('click', onCancel, { once: true });
    choices.forEach((choice) => choice.addEventListener('click', onChoice));
    openModal(overlay, { initialFocus: '#camera-intro-accept', onEscape: onCancel });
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
    loading: 'Analyse en préparation…',
    ready: 'Analyse prête · détection active',
    inactive: 'Analyse prête · détection inactive',
    error: 'Analyse momentanément indisponible'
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
  // Cas où l'introduction a déjà été validée : le bouton de lancement reste
  // le geste utilisateur qui doit déclencher la demande d'orientation.
  void requestPortraitMode();
  renderCalibrationGuide();
  const activeFacing = video.srcObject ? getCameraState().facing : null;
  const requestedFacing = facing === 'user' || facing === 'environment'
    ? facing
    : activeFacing || resolvePreferredFacing();
  return openCamera({ facing: requestedFacing });
}

async function flip() {
  const result = await nextCamera();
  if (result?.facing === 'user' || result?.facing === 'environment') {
    // Une correction manuelle devient le choix de départ suivant.
    saveCameraPreference(result.facing);
  }
  return result;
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

/**
 * Relance la caméra après une interruption.
 * - piste terminée → réouverture sur la même caméra ;
 * - `reopenIfMissing` (bouton « Réessayer » du dialogue caméra) : s'il n'y a
 *   plus de flux du tout (flip raté puis restauration impossible, CAM-07),
 *   on rouvre la dernière caméra connue au lieu d'échouer d'office.
 * I2 : une ouverture annulée ({ cancelled: true }, caméra fermée entre-temps)
 * n'est pas une réussite.
 */
async function resumeCameraAfterInterruption({ reopenIfMissing = false } = {}) {
  const reopen = async () => {
    const cam = getCameraState();
    try {
      const result = await openCamera({ deviceId: cam.deviceId || undefined, facing: cam.facing });
      return !result?.cancelled && Boolean(video.srcObject);
    } catch { return false; }
  };
  if (!video.srcObject) return reopenIfMissing ? reopen() : false;
  const track = video.srcObject.getVideoTracks?.()[0];
  if (track?.readyState === 'ended') return reopen();
  if (track?.muted) return false;
  try {
    const play = video.play();
    if (play?.then) await play;
  } catch { return false; }
  return true;
}

export {
  open,
  flip,
  setEngineStatus,
  withBusy,
  resumeCameraAfterInterruption
};
