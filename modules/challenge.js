/* ============================================================
   ORI-CHALLENGE — CHALLENGE (Feature 2)
   Flux : Config → Calibration → Countdown → Run → Résultat
   Source : ROADMAP Feature 2, skill on-device-pose-counting.
   ============================================================ */

import { router } from './router.js';
import { state } from './state.js';
import { getRecord, getCalibrationForCamera, saveCalibration, saveSession, updateSession, saveVideo, trimVideos, metricKeyOf, getSettings } from './storage.js';
import { setSharedLm, getSharedLm, clearSharedLm } from './pose-share.js';
import {
  animateScore, renderArcadeRank, renderCoach, resetLiveCombo, updateLiveCombo, triggerHaptic
} from './result-effects.js';
import {
  video, overlay, closeCamera, cameraError, estimateLightLevel, currentVisibleView,
  startRec, pauseRec, resumeRec, paintRec, stopRec, releaseRecordingBlob,
  setLastLandmarks, drawSkeleton, drawGhostSkeleton, getCameraState
} from './video.js';
import { ghost } from './ghost.js';
import { open as openCamera, flip as nextCamera, withBusy } from './camera-controller.js';
import {
  counter, speedProfiles, tempos, loadModel, detect, buildSignal
} from './modes.js';
import { magic } from './magic.js';
import { shareCard, shareVideo, shareVsChallenge } from './share.js';
import { calibrationFromCounter, needsRecalibration, calTimeoutElapsed, summarizeCalibrationCycles, isLightOk, CAL_MIN_BODY_PX } from './calibration.js';
import { showToast } from './toast.js';
import { setVisibilityActive } from './visibility-pause.js';
import { openModal, closeModal } from './modal.js';
import { setPwaSessionActive } from './pwa.js';
import {
  attachVideo as coreAttachVideo,
  attachVideoToStage as coreAttachVideoToStage,
  updateMagicSurface as coreUpdateMagicSurface,
  setupMagicLive as coreSetupMagicLive,
  startCalLoop as coreStartCalLoop,
  stopCalLoop as coreStopCalLoop,
  startCountdown as coreStartCountdown,
  startRunLoop as coreStartRunLoop,
  stopRunLoop as coreStopRunLoop,
  startWatchdog, fpsFrom
} from './session-core.js';
import { CAL, RUN } from './cal-constants.js';
import {
  finalizeSession, shareFeedback, epochFromPerf, createPartialBodyTracker, renderPartialBody
} from './session-logic.js';

/* ---------- État de session ---------- */

const MODE = 'challenge';

const session = {
  tempo: 'sprint',
  duration: 15000,
  speed: 'standard',
  magic: false,
  startAt: 0,          // MOD-18 : horloge monotone (performance.now)
  heldAt: null,        // MOD-13 : début du gel pendant la confirmation d'abandon
  raf: null,
  vfc: null,
  fpsWindow: [],
  result: null,
  calibrationOk: false,
  lastReplayUrl: null // P0 5.4 : Object URL replay (révoquée au remplacement/fermeture)
};

const checks = { pose: false, angle: false, frame: false, light: false, still: false, size: false };
let lastGuidanceMsg = null;
let lastGuidanceAt = 0;
const GUIDANCE_HYSTERESIS_MS = 600;
let lastLightSample = -Infinity;
let lowLightSince = null; // début de basse lumière continue (avertissement après 2 s)
let fullBodyOkSince = null;
let fullBodyMissSince = null;

/* ---------- Helpers DOM ---------- */

const $ = (s) => document.querySelector(s);
const isActiveMode = () => state.get().selectedMode === MODE;

let retryPinned = false; // MOD-01 : « Réessayer » reste visible après un échec de calibration

function setStatus(msg, isErr = false) {
  const el = $('#cal-status');
  if (!el) return;
  // P2.2 — Hystérésis 600 ms sur les messages de guidage pour éviter le
  // clignotement quand la pose hésite à la limite du cadre. Les messages
  // d'erreur sont affichés immédiatement.
  const now = performance.now();
  if (!isErr && lastGuidanceMsg === msg && now - lastGuidanceAt < GUIDANCE_HYSTERESIS_MS) return;
  if (!isErr && lastGuidanceMsg !== msg) {
    lastGuidanceMsg = msg;
    lastGuidanceAt = now;
  }
  el.textContent = msg;
  el.style.color = isErr ? 'var(--primary)' : 'var(--text-muted)';
  $('#cal-retry')?.classList.toggle('hidden', !(isErr || retryPinned));
}

function hasValidCalibration() {
  const cal = getCalibrationForCamera(getCameraState());
  return Boolean(cal && !needsRecalibration(cal, getCameraState()));
}

function updateCalSkip() {
  const button = $('#cal-skip');
  if (!button) return;
  const valid = hasValidCalibration();
  button.disabled = !valid;
  button.setAttribute('aria-disabled', String(!valid));
  button.classList.toggle('hidden', !valid);
}

function getFps(t) {
  return fpsFrom(session.fpsWindow, t);
}

function currentRunKey() {
  return metricKeyOf({
    mode: MODE,
    tempo: session.tempo,
    duration: session.duration,
    speed: session.speed,
    metric: tempos[session.tempo].metric
  });
}

/** Libellés des lignes de stats du résultat (gabarit partagé par les 3 modes). */
function setResultStatLabels(first, second) {
  const a = $('#result-cadence')?.previousElementSibling;
  const b = $('#result-regularite')?.previousElementSibling;
  if (a) a.textContent = first;
  if (b) b.textContent = second;
}

/* ---------- Configuration ---------- */

function resetLaunchButtons() {
  for (const id of ['#config-cta', '#launch-direct']) {
    const button = $(id);
    if (button) { button.disabled = false; button.removeAttribute('aria-busy'); }
  }
}

/** Rendu d'une rangée de pills sélectionnables (UI-08 : aria-pressed). */
function renderPills(wrap, items, isSelected, onPick) {
  if (!wrap) return;
  wrap.innerHTML = '';
  for (const item of items) {
    const selected = isSelected(item.value);
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'pill' + (selected ? ' selected' : '');
    b.setAttribute('aria-pressed', String(selected));
    b.textContent = item.label;
    b.dataset.value = item.value;
    b.addEventListener('click', () => onPick(item.value));
    wrap.appendChild(b);
  }
}

function renderConfig() {
  resetLaunchButtons();
  // §9.1 : le record affiché est celui de la CONFIG COURANTE (tempo + durée +
  // vitesse + métrique) — jamais le max de configs incompatibles.
  const rec = getRecord(MODE, currentRunKey());
  $('#config-record').textContent = rec > 0 ? `Record : ${rec}` : 'Pas encore de record';
  renderTempoPills();
  renderDurationPills();
  renderSpeedPills();
  renderMagicToggle();
}

/** MOD-07 : impose une configuration (ex. défi du jour Sprint 15 s). */
function setChallengeConfig({ tempo, duration, speed } = {}) {
  if (tempo && tempos[tempo]) session.tempo = tempo;
  if (Number.isFinite(duration) && duration > 0) session.duration = duration;
  if (speed && speedProfiles[speed]) session.speed = speed;
}

function renderTempoPills() {
  renderPills($('#config-tempo'),
    Object.keys(tempos).map((id) => ({ value: id, label: tempos[id].label })),
    (id) => session.tempo === id,
    (id) => {
      session.tempo = id;
      session.duration = tempos[id].dur;
      renderTempoPills();
      renderDurationPills();
    });
}

function renderDurationPills() {
  renderPills($('#config-duration'),
    [15, 30, 60].map((d) => ({ value: d, label: `${d}s` })),
    (d) => session.duration === d * 1000,
    (d) => {
      session.duration = d * 1000;
      renderDurationPills();
    });
}

function renderSpeedPills() {
  renderPills($('#config-speed'),
    Object.keys(speedProfiles).map((id) => ({ value: id, label: speedProfiles[id].label })),
    (id) => session.speed === id,
    (id) => {
      session.speed = id;
      renderSpeedPills();
    });
}

function renderMagicToggle() {
  const t = $('#config-magic');
  if (!t) return;
  t.setAttribute('aria-checked', String(session.magic));
}

/* ---------- Calibration ---------- */

// null | 'learning' | 'retrying' | 'done' | 'failed'
let calibrationPhase = null;
const calHandles = { vfc: null, raf: null }; // handles rVFC/RAF (session-core)
let calStart = 0;
let calSessionToken = 0; // P0.B / MOD-04 : ignore les callbacks d'une session précédente
let calReady = false;     // précondition : pose stable avant les mouvements
let calReadySince = null;
let canHandsUpLaunch = false; // MOD-05 : départ mains levées seulement avec une calibration valide
let calCenter = null;     // centre du corps (check « still »)
let stillSince = null;
let handSince = null;
let launching = false; // anti double-trigger du départ direct
let runRunning = false;   // P1.D : la boucle run tourne
let runFinishing = false; // P1.D : finalisation en cours / faite
let runFinishPromise = null;
let ghostEnabled = false; // MOD-12 : pas de fantôme en tempo « peak »
const countdownTok = { value: 0 }; // P0 5.2 : annulation du countdown (session-core)
const watchdogRef = { id: null };  // P2-3 : watchdog de fin de run (session-core)
const partialBody = createPartialBodyTracker(RUN.PARTIAL_BODY_MS); // MOD-11

const isCalibrating = () => router.current === 'calibration'
  && (calibrationPhase === 'learning' || calibrationPhase === 'retrying');

/** Remet à zéro le suivi de pose d'une tentative de calibration. */
function resetCalibrationTracking() {
  calReady = false;
  calReadySince = null;
  calCenter = null;
  stillSince = null;
  handSince = null;
  lowLightSince = null;
  fullBodyOkSince = null;
  fullBodyMissSince = null;
  lastLightSample = -Infinity;
}

/**
 * MOD-02 / AUD-02 : abandon unique du mode (Back en calibration/countdown/run,
 * changement de caméra en run, abandon de visibilité). Remet tout l'état de
 * session à neuf ; MOD-04 : invalide les callbacks asynchrones en vol.
 */
function abandonChallenge({ closeCam = true } = {}) {
  calSessionToken++;
  countdownTok.value++;
  stopCalLoop();
  if (runRunning) void stopRec().catch(() => {});
  runRunning = false;
  session.heldAt = null;
  stopRunLoop();
  calibrationPhase = null;
  retryPinned = false;
  launching = false;
  setVisibilityActive(false);
  setPwaSessionActive(false);
  resetLiveCombo();
  partialBody.reset();
  renderPartialBody(false);
  magic.setEnabled(false);
  magic.resetSmooth();
  $('#magic-live')?.classList.add('hidden');
  clearSharedLm();
  if (closeCam) closeCamera();
}

document.addEventListener('ori-visibility-resumed', (event) => {
  if (!isActiveMode()) return;
  const delta = Math.max(0, Number(event.detail?.delta) || 0);
  if (runRunning) {
    if (session.heldAt !== null) return; // gelé par la confirmation : la reprise viendra de là
    session.startAt += delta;
    counter.shiftClock?.(delta); // MOD-09 (I1)
    coreStopRunLoop(session);
    startRunLoop();
  } else if (isCalibrating()) {
    calStart += delta;
    counter.shiftClock?.(delta);
    if (calibrationPhase === 'learning') {
      stopCalLoop();
      startCalLoop();
    }
  } else if (router.current === 'countdown') {
    countdownTok.value++;
    startCountdown();
  }
});
document.addEventListener('ori-visibility-abort', () => {
  if (!isActiveMode()) return;
  if (runRunning) {
    finishRun({ interrupted: true });
  } else if (router.current === 'calibration' || router.current === 'countdown') {
    abandonChallenge();
    router.show('home', { transition: 'back', replace: true });
    showToast('Session interrompue. Aucun score n’a été enregistré.');
  }
});
document.addEventListener('ori-analysis-error', () => {
  if (!isActiveMode()) return;
  if (runRunning) {
    finishRun({ interrupted: true });
    return;
  }
  if (isCalibrating()) {
    stopCalLoop();
    calibrationPhase = 'failed';
    setStatus('Analyse momentanément indisponible. Réessaie.', true);
  }
});
// MOD-13 : la confirmation d'abandon gèle la session (timer, watchdog, enregistrement).
document.addEventListener('ori-session-hold', (event) => {
  if (!isActiveMode()) return;
  if (event.detail?.held) {
    if (runRunning && session.heldAt === null) {
      session.heldAt = performance.now();
      coreStopRunLoop(session, watchdogRef);
      pauseRec();
    } else if (router.current === 'countdown') {
      countdownTok.value++;
    }
    return;
  }
  if (runRunning && session.heldAt !== null) {
    const delta = Math.max(0, performance.now() - session.heldAt);
    session.heldAt = null;
    session.startAt += delta;
    counter.shiftClock?.(delta);
    resumeRec();
    startRunWatchdog();
    startRunLoop();
  } else if (router.current === 'countdown') {
    startCountdown();
  }
});
// MOD-03 : le CTA redevient actif à chaque retour sur l'écran de config.
document.addEventListener('ori-route-changed', (event) => {
  if (event.detail?.screen === 'config' && isActiveMode() && !launching) resetLaunchButtons();
});

function enterCalibration(replace = false) {
  // Réinitialisation complète (P0.B)
  stopCalLoop();
  calStart = 0;
  const token = ++calSessionToken;

  router.show('calibration', { transition: 'forward', replace });
  setVisibilityActive(true);
  calibrationPhase = 'learning';
  counter.reset();
  counter.speed = 'standard'; // P2-6 : calibration robuste (profil neutre, comme Fun/Rythmé)
  for (const k of Object.keys(checks)) checks[k] = false;
  resetCalibrationTracking();
  retryPinned = false;
  canHandsUpLaunch = false;
  $('#light-warning')?.classList.add('hidden');
  const progress = $('#cal-progress');
  if (progress) progress.textContent = `0/${CAL.TARGET_CYCLES}`;
  renderChecks();
  setStatus('Préparation…');
  updateCalSkip();

  startCameraAndModel(token).then((res) => {
    if (token !== calSessionToken || router.current !== 'calibration') return; // session périmée
    if (res.error) return;                          // erreur déjà affichée
    if (res.cancelled) {                            // I2 : ouverture supplantée
      calibrationPhase = 'failed';
      setStatus('Caméra interrompue. Réessaie.', true);
      return;
    }
    updateCalSkip();
    canHandsUpLaunch = hasValidCalibration();
    setStatus('Fais 3 fa’arapu naturels. On s’occupe du reste.');
    calStart = performance.now(); // P0-1 : même horloge que le tick caméra (rVFC)
    startCalLoop();
  });
}

/**
 * Ouvre caméra + modèle pour la session `token`.
 * Retourne { ok } | { cancelled } (I2 : ouverture supplantée) | { error }.
 * Les effets de bord ne s'appliquent que si la session est toujours courante.
 */
async function startCameraAndModel(token) {
  const current = () => token === calSessionToken;
  try {
    // Reprendre la caméra validée pendant la calibration (frontale ou arrière)
    // au lieu de réimposer la caméra arrière au départ direct.
    const res = await openCamera();
    if (res?.cancelled || !current()) return { cancelled: true };
    attachVideo();
    await loadModel((msg) => { if (current()) setStatus(msg); });
    if (!current()) return { cancelled: true };
    return { ok: true };
  } catch (e) {
    const err = cameraError(e);
    const msg = `${err.title} — ${err.text}`;
    if (current()) {
      setVisibilityActive(false);
      closeCamera();
      setStatus(msg, true);
      calibrationPhase = 'failed';
    }
    return { error: msg };
  }
}

function attachVideo() {
  coreAttachVideo(video, overlay);
}

/** Affiche la caméra live sur le stage du run (prévisualisation pendant la session). */
function attachVideoToStage() {
  coreAttachVideoToStage(video, overlay, { withOverlay: true });
}

function startCalLoop() {
  coreStartCalLoop(tickCalibration, () => calibrationPhase === 'learning' || calibrationPhase === 'done', calHandles);
}

let pendingOverlayRaf = null; // P2 audit : RAF de dessin possédé + annulable

/** Programme un dessin d'overlay (un seul en attente max, annulé au back). */
function scheduleOverlayDraw() {
  if (pendingOverlayRaf) return;
  pendingOverlayRaf = requestAnimationFrame(() => {
    pendingOverlayRaf = null;
    drawOverlay();
  });
}

function stopCalLoop() {
  coreStopCalLoop(calHandles);
  if (pendingOverlayRaf) cancelAnimationFrame(pendingOverlayRaf);
  pendingOverlayRaf = null;
}

function renderChecks() {
  for (const k of Object.keys(checks)) {
    const el = document.querySelector(`[data-check="${k}"]`);
    if (el) el.classList.toggle('ok', checks[k]);
  }
}

function drawOverlay() {
  const lm = getSharedLm();
  if (!overlay) return;
  const host = overlay.parentElement;
  if (!host) return;
  const r = host.getBoundingClientRect();
  if (!r.width || !r.height) return;
  const d = Math.min(devicePixelRatio || 1, 2);
  const pw = Math.round(r.width * d);
  const ph = Math.round(r.height * d);
  // Resize uniquement si nécessaire (réinitialise le contexte)
  if (overlay.width !== pw) overlay.width = pw;
  if (overlay.height !== ph) overlay.height = ph;
  const ctx = overlay.getContext('2d');
  // Échelle DPR appliquée au contexte : on dessine en coords CSS (logiques).
  ctx.setTransform(d, 0, 0, d, 0, 0);
  ctx.clearRect(0, 0, r.width, r.height);
  if (!lm) return;
  // Squelette réel du joueur
  drawSkeleton(ctx, lm, {
    sourceWidth: video.videoWidth,
    sourceHeight: video.videoHeight,
    width: r.width,
    height: r.height,
    fit: getCameraState().fit || 'cover',
    mirrored: false // le miroir front est déjà appliqué via CSS scaleX sur la vidéo + le canvas
  }, { isCalibrating: calibrationPhase === 'learning' || calibrationPhase === 'done' });

  // Silhouette fantôme (Mode Ghost calé sur le record personnel) — MOD-12 :
  // désactivée en tempo « peak » (un nombre de tours n'y a pas de sens).
  if (runRunning && ghostEnabled) {
    const elapsedSec = (performance.now() - session.startAt) / 1000;
    const ghostState = ghost.update(elapsedSec, counter.count, lm);
    if (ghostState && ghostState.landmarks) {
      drawGhostSkeleton(ctx, ghostState.landmarks, {
        sourceWidth: video.videoWidth,
        sourceHeight: video.videoHeight,
        width: r.width,
        height: r.height,
        fit: getCameraState().fit || 'cover',
        mirrored: false
      }, { delta: ghostState.delta });
    }
  }
}

/** Avertissement « lumière faible » après 2 s continues (#light-warning, I5). */
function updateLightWarning(t) {
  const warningEl = $('#light-warning');
  if (!warningEl) return;
  const lowFor2s = lowLightSince !== null && t - lowLightSince > CAL.LOW_LIGHT_WARNING_MS;
  warningEl.classList.toggle('hidden', !lowFor2s);
}

function tickCalibration(t) {
  getFps(t);
  const res = detect(t);
  const lm = res?.landmarks;
  setSharedLm(lm);
  if (!lm) {
    if (calibrationPhase !== 'learning') { scheduleOverlayDraw(); return; }
    calReady = false;
    calReadySince = null;
    stillSince = null;
    calCenter = null;
    handSince = null;
    setStatus('Recule un peu pour voir tout ton corps.');
    scheduleOverlayDraw();
    return;
  }

  // P0-1 : le cadrage se juge dans ce que l'utilisateur VOIT
  // (currentVisibleView), pas dans la frame brute envoyée à MediaPipe.
  const sig = buildSignal(lm, res.worldLandmarks, currentVisibleView());
  if (!sig) {
    calReady = false;
    calReadySince = null;
    scheduleOverlayDraw();
    return;
  }
  const { signalA, signalB, visMin, visAvg, inFrame, fullBodyFramed, deg } = sig;

  checks.pose = visMin > 0.5;
  checks.angle = deg <= 35;
  checks.frame = inFrame;
  // Contrôle lumière FPS-indépendant : échantillonnage à 2 Hz.
  if (t - lastLightSample >= CAL.LIGHT_SAMPLE_MS) {
    lastLightSample = t;
    // P0-1 : mesurer la lumière sur la zone visible uniquement.
    const lightInfo = estimateLightLevel(currentVisibleView());
    if (lightInfo) {
      checks.light = isLightOk(lightInfo);
      if (!checks.light) {
        if (lowLightSince === null) lowLightSince = t;
      } else {
        lowLightSince = null;
      }
    } else {
      // P1-1 : mesure indisponible → ne PAS bloquer la calibration dessus.
      checks.light = true;
      lowLightSince = null;
    }
  }
  updateLightWarning(t);
  // Cadrage complet avec tolérance temporelle FPS-indépendante.
  if (fullBodyFramed) {
    if (fullBodyOkSince === null) fullBodyOkSince = t;
    fullBodyMissSince = null;
  } else {
    if (fullBodyMissSince === null) fullBodyMissSince = t;
    if (t - fullBodyMissSince >= CAL.FULLBODY_MISS_MS) fullBodyOkSince = null;
  }
  const bodyFramedStable = fullBodyOkSince !== null && t - fullBodyOkSince >= CAL.FULLBODY_STABLE_MS;
  // « still » = centre du corps stable (timestamp)
  const sc = lm[11] && lm[12] && lm[23] && lm[24]
    ? {
        x: (lm[11].x + lm[12].x + lm[23].x + lm[24].x) / 4,
        y: (lm[11].y + lm[12].y + lm[23].y + lm[24].y) / 4
      }
    : null;
  if (sc) {
    if (calCenter) {
      const jump = Math.hypot(sc.x - calCenter.x, sc.y - calCenter.y);
      if (jump < CAL.STILL_JUMP_MAX) {
        if (stillSince === null) stillSince = t;
      } else {
        stillSince = null;
      }
    } else if (stillSince === null) {
      stillSince = t; // premier centre, on arme le timer
    }
    calCenter = sc;
  } else {
    stillSince = null;
  }
  checks.still = stillSince !== null && t - stillSince >= CAL.STILL_MS;
  renderChecks();

  // Précondition stricte : la pose doit être visible, dans le cadre, de face,
  // puis stable avant que les mouvements ne servent à apprendre l'amplitude.
  if (!(checks.pose && checks.frame && checks.angle)) {
    calReady = false;
    calReadySince = null;
    stillSince = null;
    calCenter = null;
    handSince = null;
    setStatus(!checks.pose ? 'Améliore la lumière et garde tout le corps visible.'
      : !checks.frame ? 'Recule un peu pour garder pieds et épaules dans le cadre.'
        : 'Place-toi davantage face à la caméra.');
    scheduleOverlayDraw();
    return;
  }
  if (!checks.light) {
    setStatus('Lumière insuffisante ou contre-jour. Éclaire mieux ton visage.');
    scheduleOverlayDraw();
    return;
  }
  // P1-4 : le sujet doit occuper assez de pixels pour une calibration fiable.
  checks.size = sig.bodyPx >= CAL_MIN_BODY_PX;
  if (!checks.size) {
    setStatus('Rapproche-toi : ton corps est trop petit dans l’image pour une calibration fiable.');
    scheduleOverlayDraw();
    return;
  }
  if (!bodyFramedStable) {
    // Tolérance : on ne bloque pas encore, on guide seulement.
    setStatus('Recule-toi un peu pour voir les pieds et la tête.');
  }

  // Hands-Free Launch FPS-indépendant — MOD-05 : même garde que « cal-skip »
  // (calibration valide pour la caméra courante), sinon on guide sans lancer.
  const handsUp = lm[15] && lm[16] && lm[0] &&
    lm[15].y < lm[0].y && lm[16].y < lm[0].y &&
    (lm[15].visibility ?? 1) > 0.4 && (lm[16].visibility ?? 1) > 0.4;
  if (handsUp && calibrationPhase === 'learning') {
    if (handSince === null) handSince = t;
    if (t - handSince >= CAL.HANDS_UP_MS) {
      handSince = null;
      if (canHandsUpLaunch && hasValidCalibration()) {
        setStatus('🙌 Mains levées ! Lancement immédiat…');
        startCountdown();
        return;
      }
      setStatus('Calibration requise : fais d’abord 3 fa’arapu amples.');
    }
  } else {
    handSince = null;
  }

  const handsHint = canHandsUpLaunch ? ' ou lève les 2 mains 🙌 pour lancer' : '';
  if (!calReady) {
    if (!checks.still) {
      setStatus(`Reste immobile${handsHint}.`);
      calReadySince = null;
      scheduleOverlayDraw();
      return;
    }
    calReady = true;
    calReadySince = t;
    // MOD-01 : le délai de calibration ne court qu'une fois le cadrage valide
    // (l'installation devant la caméra ne consomme plus les 12 s).
    calStart = t;
    setStatus(`Fais 3 fa’arapu amples${handsHint}.`);
  }
  if (calReadySince === null) calReadySince = t;
  if (t - calReadySince < CAL.VALID_MS) {
    scheduleOverlayDraw();
    return;
  }

  if (res.cached || calibrationPhase !== 'learning') {
    scheduleOverlayDraw();
    return;
  }
  counter.push(t, signalA, signalB, visAvg, true);

  const n = counter.cycles.length;
  $('#cal-progress').textContent = `${Math.min(n, CAL.TARGET_CYCLES)}/${CAL.TARGET_CYCLES}`;
  const shouldFinalize = n >= CAL.TARGET_CYCLES
    || (n >= CAL.MIN_CYCLES && calTimeoutElapsed(t, calStart, CAL.EARLY_FINALIZE_MS));
  if (shouldFinalize) {
    calibrationPhase = 'done';
    const summary = summarizeCalibrationCycles(counter.cycles);
    if (!summary.ok) {
      calibrationPhase = 'failed';
      setStatus('Mouvements trop irréguliers. Recommence plus lentement et plus amplement.', true);
      const failTok = calSessionToken;
      setTimeout(() => {
        if (failTok === calSessionToken && router.current === 'calibration') enterCalibration(true);
      }, CAL.IRREGULAR_RETRY_MS);
      scheduleOverlayDraw();
      return;
    }
    counter.setCalibration(summary.amplitude);
    // §6.2 : calibration versionnée schemaVersion 2 (cameraKey + quality).
    saveCalibration(calibrationFromCounter(counter, getCameraState(), summary));
    session.calibrationOk = true;
    setStatus('Calibration réussie ! Lancement…');
    const okToken = calSessionToken;
    setTimeout(() => {
      if (okToken !== calSessionToken || router.current !== 'calibration') return; // session périmée
      startCountdown();
    }, CAL.SUCCESS_DELAY_MS);
  } else if (calTimeoutElapsed(t, calStart) && n < CAL.MIN_CYCLES) {
    // MOD-01 : la boucle s'arrête (phase ≠ learning) ; elle est RELANCÉE après
    // le délai et « Réessayer » reste visible pendant toute la nouvelle tentative.
    calibrationPhase = 'retrying';
    retryPinned = true;
    setStatus('Aucun mouvement détecté. Répète les fa’arapu plus amples.', true);
    const reToken = calSessionToken;
    setTimeout(() => {
      if (reToken !== calSessionToken || router.current !== 'calibration' || calibrationPhase !== 'retrying') return;
      calibrationPhase = 'learning';
      counter.reset();
      resetCalibrationTracking();
      calStart = performance.now(); // réarmé de nouveau quand le cadrage redevient valide
      setStatus('Fais 3 fa’arapu naturels. On s’occupe du reste.');
      stopCalLoop();
      startCalLoop();
    }, CAL.NO_MOVE_RETRY_MS);
  }
  scheduleOverlayDraw();
}

/* ---------- Countdown ---------- */

function startCountdown() {
  stopCalLoop();
  calibrationPhase = 'done';
  router.show('countdown', { transition: 'forward', replace: true });
  coreStartCountdown({ mode: MODE, onGo: startRun, tokenRef: countdownTok });
}

/* ---------- Run ---------- */

function startRunWatchdog() {
  // P2-3 : watchdog de fin de run (le timer ne doit pas dépendre des frames).
  // MOD-18 : départ monotone converti pour le calcul Date.now() - startAt.
  startWatchdog({
    startAt: () => epochFromPerf(session.startAt),
    duration: () => session.duration,
    isRunning: () => runRunning && session.heldAt === null,
    onFinish: () => finishRun(),
    ref: watchdogRef
  });
}

function startRun() {
  router.show('run', { transition: 'forward', replace: true });
  attachVideoToStage();
  const label = $('#run-label');
  if (label) label.textContent = "FA'ARAPU";
  calibrationPhase = null;
  counter.reset();
  counter.speed = session.speed;
  session.startAt = performance.now();
  session.heldAt = null;
  session.fpsWindow = [];
  partialBody.reset();
  renderPartialBody(false);

  const cal = getCalibrationForCamera(getCameraState());
  if (cal?.calAmp) counter.setCalibration(cal.calAmp);

  // Mode Magique : activable en Challenge (défaut OFF, bouton live visible)
  setupMagicLive();
  magic.resetSmooth();
  magic.setEnabled(session.magic);
  magic.setFunBoost(false);
  updateMagicSurface();

  startRec();
  session.audioIncluded = false;
  runRunning = true;      // P1.D : cycle de vie boucle run
  setPwaSessionActive(true);
  runFinishing = false;
  resetLiveCombo();
  // P1-7 : le fantôme suit la CLÉ du run en cours — MOD-12 : jamais en « peak ».
  ghostEnabled = tempos[session.tempo].metric !== 'peak';
  if (ghostEnabled) ghost.init(MODE, currentRunKey(), session.duration);
  setVisibilityActive(true);
  startRunWatchdog();
  startRunLoop();
}

/** Ancre les émojis magiques sur la même surface (transform) que la vidéo du run-stage. */
function updateMagicSurface() {
  coreUpdateMagicSurface();
}

function setupMagicLive() {
  coreSetupMagicLive(session.magic);
}

function startRunLoop() {
  coreStartRunLoop({ tick: tickRun, isRunning: () => runRunning && session.heldAt === null, handles: session });
}

function stopRunLoop() {
  coreStopRunLoop(session, watchdogRef);
}

function tickRun(t) {
  const fps = getFps(t);
  const res = detect(t);
  const lm = res?.landmarks;
  setLastLandmarks(lm);
  setSharedLm(lm);
  const nowPerf = performance.now();
  let hit = false;
  let p2p = 0;
  let visOk = false;
  if (lm) {
    const sig = buildSignal(lm, res.worldLandmarks, currentVisibleView());
    visOk = Boolean(sig && sig.visMin >= RUN.MIN_VIS);
    // P1-06 : garde visibilité minimale en run sans interrompre le timer ni paintRec
    if (visOk && !res.cached) {
      const out = counter.push(t, sig.signalA, sig.signalB, sig.visAvg, false);
      hit = out.hit;
      p2p = out.p2p;
    }

    // P0-5 : surface magique réessayée tant que la vidéo n'a pas de dimensions
    if (video.videoWidth > 0 && !magic.hasTransform) updateMagicSurface();

    // Déclencheurs gestuels magiques — AUD-16 : jamais sur une pose en cache
    // (vélocités nulles / doublons de déclenchement).
    if (magic.enabled && visOk && !res.cached) {
      magic.processLandmarks(lm);
    }
  }
  // MOD-11 : comptage suspendu (visibilité insuffisante) → indicateur visible.
  renderPartialBody(partialBody.update(nowPerf, visOk));

  // Rendu du squelette live sur le stage
  drawOverlay();

  const count = counter.count;
  const scoreEl = $('#run-score');
  if (scoreEl) scoreEl.textContent = String(count);
  const curElapsed = Math.max(1, (nowPerf - session.startAt) / 1000);
  updateLiveCombo({ count, cadence: count / curElapsed });

  // Mode Magique : giclée d'émojis à chaque roulement de hanches
  if (magic.enabled && lm && hit) {
    const intensity = Math.min(5, Math.max(1, Math.round(p2p / (counter.calAmp || 0.05))));
    magic.trigger(lm[23], intensity);
    triggerHaptic(5);
  }

  const elapsed = nowPerf - session.startAt;
  const remain = Math.max(0, session.duration - elapsed);
  const timer = $('#run-timer');
  if (timer) {
    timer.textContent = (remain / 1000).toFixed(1) + 's';
    timer.classList.toggle('warning', remain < RUN.TIMER_WARNING_MS && remain >= RUN.TIMER_DANGER_MS);
    timer.classList.toggle('danger', remain < RUN.TIMER_DANGER_MS);
  }

  paintRec({ landmarks: lm, count, startAt: epochFromPerf(session.startAt, nowPerf), duration: session.duration, fps });

  if (remain <= 0) finishRun();
}

/**
 * Finalisation unique et idempotente (timer, Stop, Back, erreur).
 * I4 / DAT-01 / MOD-06 / DAT-09 : boucles arrêtées → stopRec → résultat →
 * saveSession (attendu) → vidéo → rendu → navigation ; setPwaSessionActive(false)
 * APRÈS la sauvegarde (finally) ; exception → toast + repli, caméra fermée.
 */
function finishRun({ interrupted = false } = {}) {
  if (runFinishing) return runFinishPromise;
  runFinishing = true;
  runRunning = false;
  session.heldAt = null;
  resetLiveCombo();
  setVisibilityActive(false);
  stopRunLoop();
  partialBody.reset();
  renderPartialBody(false);
  const m = counter.metrics(performance.now()); // P0-2 : même horloge que push() (rVFC)
  const runKey = currentRunKey();
  // Record lu AVANT la sauvegarde (sinon le score se comparerait à lui-même).
  const recBefore = getRecord(MODE, runKey);
  const metric = tempos[session.tempo].metric;

  runFinishPromise = finalizeSession({
    interrupted,
    stopRecording: () => stopRec(),
    onInterrupted: () => {
      magic.setEnabled(false);
      closeCamera();
      showToast('Session interrompue. Aucun score n’a été enregistré.');
      router.show('home', { transition: 'back' });
    },
    buildResult: (blob) => {
      const score = metric === 'peak' ? Math.round(m.peak * 10) / 10 : m.count;
      session.result = {
        id: String(Date.now()), // ID commun vidéo + session (replay dans l'Historique)
        mode: MODE,
        score,
        metric,
        count: m.count,
        peak: m.peak,
        avg: m.avg,
        cadence: m.avg,
        reg: m.reg,
        duration: session.duration,
        date: new Date().toISOString(),
        tempo: session.tempo,
        speed: session.speed,
        metricKey: runKey,
        recordBreak: score > 0 && score > recBefore,
        audioIncluded: false,
        blob
      };
      return session.result;
    },
    persist: (r) => saveSession({
      id: r.id,
      mode: r.mode,
      score: r.score,
      count: r.count,
      peak: r.peak,
      pointsFun: 0,
      cadence: r.avg,
      regularity: r.reg,
      duration: r.duration,
      date: r.date,
      recordBreak: r.recordBreak,
      tempo: r.tempo,
      speed: r.speed,
      metric: r.metric,
      metricKey: r.metricKey,
      audioIncluded: r.audioIncluded
    }),
    persistVideo: async (r, blob) => {
      if (!blob) return;
      // Persistance vidéo IndexedDB (5 dernières, auto-suppression — VI-04)
      try {
        await saveVideo(r.id, blob, { mode: MODE });
        await trimVideos(5);
      } catch { showToast('Replay non sauvegardé, score conservé. Le stockage vidéo est indisponible.'); }
    },
    render: (r) => {
      // AUD-17 : plus d'explosion finale — elle était dessinée sur le canvas
      // magique du run-stage, masqué dès l'affichage du résultat (invisible par
      // construction). Le Mode Magique est simplement désactivé.
      magic.setEnabled(false);
      $('#magic-live')?.classList.add('hidden');
      // P0 5.4 : fermer la caméra AVANT d'afficher Résultat (zéro track hors run)
      closeCamera();
      renderResult(r);
    },
    show: () => router.show('result', { transition: 'forward', replace: true }),
    onError: (error, r) => recoverFinish(r),
    release: () => setPwaSessionActive(false)
  });
  return runFinishPromise;
}

/** Repli d'une finalisation en échec : caméra fermée, toast, résultat si possible. */
function recoverFinish(r) {
  magic.setEnabled(false);
  $('#magic-live')?.classList.add('hidden');
  closeCamera();
  showToast('La session n’a pas pu être enregistrée correctement.');
  if (r) {
    try {
      renderResult(r);
      router.show('result', { transition: 'forward', replace: true });
      return;
    } catch { /* rendu impossible → accueil */ }
  }
  router.show('home', { transition: 'back' });
}

function renderResult(r) {
  $('#result-score').textContent = '0';
  animateScore(r.score, r.metric === 'peak');
  renderArcadeRank(r);
  renderCoach({ ...r, recordBreak: r.recordBreak, reg: r.reg });

  $('#result-label').textContent = r.metric === 'peak' ? 'tours/s (max)' : 'fa’arapu';
  $('#result-record').classList.toggle('hidden', !r.recordBreak);
  setResultStatLabels('Cadence', 'Régularité');
  $('#result-cadence').textContent = `${r.avg.toFixed(1)} tours/s`;
  $('#result-regularite').textContent = `${Math.round(r.reg * 100)} %`;
  $('#result-mode').textContent = `Ori Challenge · ${tempos[r.tempo].label} · ${speedProfiles[r.speed]?.label ?? 'Standard'}`;
  $('#result-tempo').textContent = `${Math.round(r.duration / 1000)}s`;
  $('#result-audio').textContent = r.audioIncluded ? 'Inclus' : 'Vidéo seule';

  const wrap = $('#result-replay');
  if (r.blob) {
    const v = $('#replay-video');
    // P0 5.4 : révoquer l'ancienne Object URL avant d'en créer une nouvelle
    if (session.lastReplayUrl) URL.revokeObjectURL(session.lastReplayUrl);
    session.lastReplayUrl = URL.createObjectURL(r.blob);
    v.src = session.lastReplayUrl;
    v.playbackRate = 1;
    v.loop = getSettings().loopVideo !== false;
    document.querySelectorAll('#replay-speeds .speed-pill').forEach((p) => {
      const active = (p.dataset.speed || '1') === '1';
      p.classList.toggle('is-active', active);
      p.setAttribute('aria-pressed', String(active)); // UI-08
    });
    wrap.classList.remove('hidden');
    $('#result-replay-empty')?.classList.add('hidden');
  } else {
    wrap.classList.add('hidden');
    $('#result-replay-empty')?.classList.remove('hidden');
  }
}

/* ---------- Actions ---------- */

function onLancer(event) {
  const launchButton = event?.currentTarget;
  if (launchButton?.disabled) return;
  if (launchButton) { launchButton.disabled = true; launchButton.setAttribute('aria-busy', 'true'); }
  const cal = getCalibrationForCamera(getCameraState());
  if (cal && !needsRecalibration(cal, getCameraState())) {
    // Déjà calibré et valide pour la caméra courante → proposer le choix (CDC §3.4)
    openLaunchSheet();
  } else {
    // Jamais calibré OU caméra changée → calibration directe (P0-3)
    if (cal) showToast('Caméra changée — recalibration nécessaire.');
    enterCalibration();
  }
}

function openLaunchSheet() {
  $('#sheet-overlay').classList.add('open');
  $('#launch-sheet').classList.add('open');
  openModal($('#launch-sheet'), { initialFocus: '#launch-direct', onEscape: closeLaunchSheet });
}

function closeLaunchSheet() {
  $('#sheet-overlay').classList.remove('open');
  $('#launch-sheet').classList.remove('open');
  const launchButton = $('#config-cta');
  if (launchButton && !launching) { launchButton.disabled = false; launchButton.removeAttribute('aria-busy'); }
  closeModal($('#launch-sheet'));
}

/** MOD-04 : départ direct (calibration existante). Chaque await est suivi d'une
 *  vérification du jeton et de l'écran courant ; I2 : ouverture annulée → abandon. */
async function onLaunchDirect(event) {
  const launchButton = event.currentTarget;
  if (launching) return;
  launchButton.disabled = true;
  launchButton.setAttribute('aria-busy', 'true');
  // P0-3 : garde défensive — si la caméra courante invalide la calib → recalibrer
  if (!hasValidCalibration()) {
    closeLaunchSheet();
    showToast('Caméra changée — recalibration nécessaire.');
    enterCalibration();
    return;
  }
  launching = true;
  const token = ++calSessionToken;
  closeLaunchSheet();
  try {
    const res = await startCameraAndModel(token);
    if (token !== calSessionToken) return; // Back / autre session entre-temps
    if (router.current !== 'config' || !isActiveMode()) {
      setVisibilityActive(false);
      closeCamera();
      return;
    }
    if (res.cancelled) return;
    if (res.error) {
      showToast(res.error);
      return;
    }
    setVisibilityActive(true); // I3 : le compte à rebours se suspend en arrière-plan
    startCountdown();
  } finally {
    launching = false;
    launchButton.disabled = false;
    launchButton.removeAttribute('aria-busy');
    if (router.current === 'config') resetLaunchButtons();
  }
}

function onStopRun() {
  stopRunLoop();
  finishRun();
}

async function onFlipCamera() {
  let res;
  try {
    res = await withBusy([$('#cal-flip'), $('#run-flip')], () => nextCamera());
  } catch (e) {
    const err = cameraError(e);
    if (router.current === 'calibration') {
      calibrationPhase = 'failed';
      stopCalLoop();
    }
    setStatus(`${err.title} — ${err.text}`, true);
    return;
  }
  // Bascule déjà en cours (boutons occupés) ou ouverture supplantée : rien à faire.
  if (!res || res.cancelled) return;

  // Une caméra différente invalide la calibration en cours et le compteur du
  // run. On redémarre proprement la calibration au lieu de scorer avec un
  // mouvement calibré sur une autre optique (MOD-02 : abandon commun).
  if (router.current === 'run') {
    abandonChallenge({ closeCam: false });
    showToast('Caméra changée — recalibration nécessaire.');
    enterCalibration(true);
  } else if (router.current === 'calibration') {
    enterCalibration(true);
  }
}

function onRetry() {
  releaseReplay();
  closeCamera();
  enterCalibration(true); // remplace l'écran courant (pas de doublon dans la pile)
}

function onGoHome() {
  releaseReplay();
  closeCamera();
  stopRunLoop();
  router.show('home', { transition: 'back' });
}

/** Révoque l'Object URL du replay (critère 12 : zéro URL orpheline après un
 *  cycle). Appelé sur TOUS les chemins de sortie du résultat — le clic
 *  #result-home/#result-retry passe par router.show() direct (le hook
 *  onBack('result') n'est déclenché que par le bouton back matériel). */
function releaseReplay() {
  if (session.lastReplayUrl) {
    URL.revokeObjectURL(session.lastReplayUrl);
    session.lastReplayUrl = null;
    const v = $('#replay-video');
    if (v) v.src = '';
  }
  // P4 : le résultat est quitté — libérer le doublon du blob enregistré
  // (recording.lastBlob + chunks) et la référence du résultat, la vidéo vit
  // déjà en IndexedDB et n'est plus nécessaire en RAM.
  releaseRecordingBlob();
  session.result = null;
}

function onReplayToggle() {
  const v = $('#replay-video');
  if (!v.src) return;
  if (v.paused) v.play();
  else v.pause();
}

/** DAT-18 : `shared` uniquement pour un vrai partage système. */
async function onShare(kind, action) {
  if (!session.result) return;
  try {
    const res = await action(session.result);
    const fb = shareFeedback(res, kind);
    if (fb.shared) updateSession(session.result.id, { shared: true });
    if (fb.message) showToast(fb.message);
  } catch {
    showToast(kind === 'vs' ? 'Impossible de générer le lien de défi.'
      : kind === 'video' ? 'Impossible de partager ce replay vidéo.'
        : 'Impossible de préparer la carte de partage.');
  }
}

/* ---------- Initialisation ---------- */

function initChallenge() {
  // Garde de mode : ces handlers ne s'exécutent que si le mode actif est Challenge
  const guarded = (fn) => (...a) => {
    if (!isActiveMode()) return;
    fn(...a);
  };

  // Config
  $('#config-cta')?.addEventListener('click', guarded(onLancer));
  $('#config-back')?.addEventListener('click', guarded(() => router.back()));
  $('#config-magic')?.addEventListener('click', guarded(() => {
    session.magic = !session.magic;
    renderMagicToggle();
  }));

  // Launch sheet
  $('#launch-direct')?.addEventListener('click', guarded(onLaunchDirect));
  $('#launch-recal')?.addEventListener('click', guarded(() => {
    closeLaunchSheet();
    enterCalibration();
  }));
  $('#sheet-overlay')?.addEventListener('click', guarded(closeLaunchSheet));

  // Calibration
  $('#cal-retry')?.addEventListener('click', guarded(onRetry));
  $('#cal-skip')?.addEventListener('click', guarded(() => {
    // P0-3 : skip autorisé seulement si la calib est valide pour la caméra courante
    if (hasValidCalibration()) {
      startCountdown();
    } else {
      setStatus('Calibration requise au premier lancement.', true);
    }
  }));
  $('#cal-flip')?.addEventListener('click', guarded(onFlipCamera));
  // Le nettoyage (abandon) est fait par le hook onBack('calibration').
  $('#cal-back')?.addEventListener('click', guarded(() => router.back()));

  // Run
  $('#run-stop')?.addEventListener('click', guarded(onStopRun));
  $('#run-flip')?.addEventListener('click', guarded(onFlipCamera));
  $('#magic-live')?.addEventListener('click', guarded(() => {
    session.magic = !session.magic;
    magic.setEnabled(session.magic);
    $('#magic-live').setAttribute('aria-checked', String(session.magic));
  }));

  // Nettoyage quand on quitte le flux par back (bouton matériel / geste / UI)
  router.onBack('calibration', guarded(() => abandonChallenge()));
  router.onBack('config', guarded(() => {
    calSessionToken++; // MOD-04 : un départ direct en vol devient périmé
    closeLaunchSheet();
  }));
  router.onBack('countdown', guarded(() => abandonChallenge()));
  router.onBack('run', guarded(() => abandonChallenge()));
  router.onBack('result', guarded(() => {
    closeCamera();
    releaseReplay(); // P0 §10 : révoquer l'Object URL du replay à la fermeture
  }));

  // Résultat
  $('#result-retry')?.addEventListener('click', guarded(onRetry));
  $('#result-home')?.addEventListener('click', guarded(onGoHome));
  $('#replay-play')?.addEventListener('click', guarded(onReplayToggle));
  // Vitesse du ralenti Replay (Matrix Slow-Mo)
  document.querySelectorAll('#replay-speeds .speed-pill').forEach((btn) => {
    btn.addEventListener('click', () => {
      const speed = Number(btn.dataset.speed) || 1;
      const v = $('#replay-video');
      if (v) v.playbackRate = speed;
      document.querySelectorAll('#replay-speeds .speed-pill').forEach((p) => {
        p.classList.toggle('is-active', p === btn);
        p.setAttribute('aria-pressed', String(p === btn)); // UI-08
      });
    });
  });

  $('#share-card')?.addEventListener('click', guarded(() => onShare('card', shareCard)));
  $('#share-vs')?.addEventListener('click', guarded(() => onShare('vs', shareVsChallenge)));
  $('#share-video')?.addEventListener('click', guarded(() => onShare('video', (r) => shareVideo(r.blob))));

  // P1-5 : recalcule la surface magique quand le layout change (rotation, barre d'adresse)
  window.addEventListener('resize', guarded(() => {
    updateMagicSurface();
    magic.resize();
  }));
}

export { initChallenge, renderConfig, setChallengeConfig };
