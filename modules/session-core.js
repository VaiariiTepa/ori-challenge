/* ============================================================
   ORI-CHALLENGE — SESSION-CORE (P4 : déduplication)
   Boucles et plomberie partagées par les 3 modes (Challenge, Fun,
   Rythmé). Avant, ~150 lignes étaient copiées ×3 avec des dérives
   (ex. le guard de fraîcheur de pose P0-2 n'existait que dans un
   fichier). Une seule implémentation = un seul endroit à corriger.

   Contrat : ne dépend QUE des modules de bas niveau (video, magic,
   router, state, visibility-pause) — jamais des fichiers de modes.
   ============================================================ */

import { video, getCameraState, applyMirror, applyCameraFit } from './video.js';
import { magic } from './magic.js';
import { isVisibilityPaused } from './visibility-pause.js';
import { router } from './router.js';
import { state } from './state.js';
import { earcon } from './audio.js';

/* ---------- Caméra / canvas ---------- */

/** Monte la caméra live dans le conteneur de calibration. */
export function attachVideo(videoEl, overlayEl) {
  const host = document.querySelector('#cal-video-host');
  if (!host) return;
  host.innerHTML = '';
  videoEl.className = 'cam-video';
  host.appendChild(videoEl);
  host.appendChild(overlayEl);
  applyCameraFit();
}

/**
 * Affiche la caméra live sur le stage du run (prévisualisation pendant la
 * session). Le Challenge y monte aussi l'overlay (drawOverlay), pas Fun/Rythmé.
 * Contrat I2 : si openCamera a résolu {cancelled:true} (caméra fermée pendant
 * l'ouverture), l'appelant teste `if (res?.cancelled) return` AVANT cet attach.
 */
export function attachVideoToStage(videoEl, overlayEl, { withOverlay = false } = {}) {
  const stage = document.querySelector('#run-stage');
  if (!stage) return;
  videoEl.className = 'cam-video';
  stage.appendChild(videoEl);
  if (withOverlay) stage.appendChild(overlayEl);
  applyCameraFit();
  applyMirror(); // P0-4 : la classe miroir suit le conteneur
}

/* ---------- Mode Magique ---------- */

/** Ancre les émojis magiques sur la même surface (transform) que la vidéo du run-stage. */
export function updateMagicSurface() {
  const stage = document.querySelector('#run-stage');
  if (!stage || !video.videoWidth) return;
  const r = stage.getBoundingClientRect();
  if (!r.width || !r.height) return;
  magic.setSurface({
    sourceWidth: video.videoWidth,
    sourceHeight: video.videoHeight,
    width: r.width,
    height: r.height,
    fit: getCameraState().fit || 'cover'
  });
}

/** Crée (si besoin) le canvas magique sur le run-stage et l'attache au système. */
export function attachMagicCanvas() {
  let canvas = document.querySelector('#magic-canvas');
  if (!canvas) {
    canvas = document.createElement('canvas');
    canvas.id = 'magic-canvas';
    const stage = document.querySelector('#run-stage');
    if (stage) stage.appendChild(canvas);
  }
  magic.attach(canvas);
  applyMirror(); // P0-4 : le canvas magique hérite du miroir front
}

/** Bouton live du Mode Magique (visible sur le run) + canvas magique. */
export function setupMagicLive(enabled) {
  const btn = document.querySelector('#magic-live');
  if (!btn) return;
  btn.classList.remove('hidden');
  btn.setAttribute('aria-checked', String(enabled));
  attachMagicCanvas();
}

/* ---------- Boucle de calibration (rVFC/RAF) ---------- */

/**
 * CAM-04 / MOD-10 : une seule boucle rVFC/RAF par objet `handles`.
 * Relancer une boucle déjà active (reprise après pause, recalibration) en
 * créait une seconde qui tournait en parallèle — ticks doublés, détection
 * et comptage deux fois par frame. Chaque démarrage annule la frame
 * programmée et prend un nouvel identifiant de boucle (`handles.loopId`) :
 * une étape de l'ancienne boucle déjà en cours d'exécution ne se
 * reprogramme plus. Ne touche jamais au watchdog (startWatchdog/stopRunLoop).
 */
function cancelScheduledFrame(handles) {
  if (handles.vfc != null && typeof video.cancelVideoFrameCallback === 'function') {
    try { video.cancelVideoFrameCallback(handles.vfc); } catch { /* handle périmé */ }
  }
  if (handles.raf != null) cancelAnimationFrame(handles.raf);
  handles.vfc = handles.raf = null;
}

/** Annule la boucle courante et réserve un nouvel identifiant de boucle. */
function claimLoop(handles) {
  cancelScheduledFrame(handles);
  handles.loopId = (handles.loopId || 0) + 1;
  return handles.loopId;
}

/**
 * Lance la boucle de calibration. tick(t) est appelé à chaque frame tant que
 * isActive() renvoie true (phase 'learning'/'done') — handles = { vfc, raf }.
 */
export function startCalLoop(tick, isActive, handles) {
  const loopId = claimLoop(handles); // CAM-04 : jamais deux boucles en parallèle
  // P2-3 : détection rVFC fragile `in HTMLVideoElement.prototype` → unification `typeof video.requestVideoFrameCallback==='function'`
  const use = typeof video.requestVideoFrameCallback==='function';
  const step = (t) => {
    if (handles.loopId !== loopId) return; // boucle remplacée ou arrêtée
    if (isVisibilityPaused()) return; // reprise explicite relance la boucle
    tick(t);
    if (handles.loopId !== loopId) return; // relancée/arrêtée pendant le tick
    if (isActive()) {
      if (use) handles.vfc = video.requestVideoFrameCallback(step);
      else handles.raf = requestAnimationFrame(step);
    }
  };
  if (use) handles.vfc = video.requestVideoFrameCallback(step);
  else handles.raf = requestAnimationFrame(step);
}

/** Coupe la boucle de calibration (rVFC + RAF). */
export function stopCalLoop(handles) {
  claimLoop(handles);
}

/* ---------- Countdown (P0 5.2 : annulable) ---------- */

const COUNTDOWN_STEP_MS = 800;
const COUNTDOWN_GO_MS = 500;
// I3 : pendant une pause de visibilité, le compte à rebours ne progresse pas ;
// il vérifie à cette fréquence si la session a repris.
const COUNTDOWN_PAUSE_POLL_MS = 200;

/**
 * Compte à rebours 3/2/1/GO. Annulable : un Back/retour (ou une recalibration)
 * pendant 3/2/1/GO ne lance JAMAIS le run — chaque tick vérifie tokenRef + mode
 * + écran courant. tokenRef = { value } : incrémenté par l'appelant pour invalider.
 * onGo() est appelé après GO si le countdown est toujours vivant.
 *
 * I3 / AUD-03 : tant que isVisibilityPaused() est vrai (application en
 * arrière-plan, paysage), le compte à rebours est gelé : ni chiffre suivant,
 * ni earcon, ni onGo. Il reprend là où il en était au retour.
 */
export function startCountdown({ mode, onGo, tokenRef }) {
  const nums = ['3', '2', '1'];
  let i = 0;
  const el = document.querySelector('#countdown-num');
  el.classList.remove('count-go');
  const token = ++tokenRef.value;
  const alive = () =>
    token === tokenRef.value &&
    state.get().selectedMode === mode &&
    router.current === 'countdown';
  const go = () => {
    if (!alive()) return;
    if (isVisibilityPaused()) { setTimeout(go, COUNTDOWN_PAUSE_POLL_MS); return; }
    onGo();
  };
  const tick = () => {
    if (!alive()) return;
    if (isVisibilityPaused()) { setTimeout(tick, COUNTDOWN_PAUSE_POLL_MS); return; }
    if (i < nums.length) {
      el.textContent = nums[i];
      el.classList.remove('count-pop');
      void el.offsetWidth;
      el.classList.add('count-pop');
      earcon(i === 2 ? 'toere-high' : 'toere');
      i++;
      setTimeout(tick, COUNTDOWN_STEP_MS);
    } else {
      el.textContent = 'GO!';
      el.classList.add('count-go');
      earcon('pahu');
      setTimeout(go, COUNTDOWN_GO_MS);
    }
  };
  tick();
}

/* ---------- Boucle de run (rVFC/RAF + watchdog) ---------- */

/**
 * Lance la boucle de détection du run. tick(t) est appelé à chaque frame tant
 * que isRunning() — coupe NET dès que la fin a été lancée pendant un tick.
 * handles = { vfc, raf } (objet d'état du mode).
 */
export function startRunLoop({ tick, isRunning, handles }) {
  const loopId = claimLoop(handles); // CAM-04 : jamais deux boucles en parallèle (watchdog intact)
  // P2-3 : idem — unification rVFC
  const use = typeof video.requestVideoFrameCallback==='function';
  const step = (t) => {
    if (handles.loopId !== loopId) return; // boucle remplacée ou arrêtée
    if (!isRunning() || isVisibilityPaused()) return; // fin coupée ou pause arrière-plan
    tick(t);
    if (!isRunning() || handles.loopId !== loopId) return; // fin lancée / boucle relancée pendant le tick → stop NET
    if (use) handles.vfc = video.requestVideoFrameCallback(step);
    else handles.raf = requestAnimationFrame(step);
  };
  if (use) handles.vfc = video.requestVideoFrameCallback(step);
  else handles.raf = requestAnimationFrame(step);
}

/** Coupe la boucle de run (rVFC + RAF) et le watchdog éventuel. */
export function stopRunLoop(handles, watchdogRef = null) {
  claimLoop(handles);
  if (watchdogRef?.id) { clearInterval(watchdogRef.id); watchdogRef.id = null; }
}

/**
 * Watchdog de fin de run (P2-3) : le timer ne doit PAS dépendre des frames
 * vidéo (si le flux se fige, la session se termine quand même). ref = { id }.
 */
export function startWatchdog({ startAt, duration, isRunning, onFinish, ref }) {
  if (ref.id) clearInterval(ref.id);
  ref.id = setInterval(() => {
    if (isRunning() && !isVisibilityPaused() && Date.now() - startAt() >= duration()) onFinish();
  }, 250);
  return ref.id;
}

/* ---------- FPS ---------- */

/** FPS mesuré sur une fenêtre glissante (45 échantillons, min 8 pour un calcul). */
export function fpsFrom(win, t) {
  win.push(t);
  if (win.length > 45) win.shift();
  return win.length < 8
    ? 0
    : (win.length - 1) * 1000 / (win.at(-1) - win[0]);
}
