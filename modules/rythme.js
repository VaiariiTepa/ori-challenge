/* ============================================================
   ORI-CHALLENGE — RYTHMÉ (Feature 3)
   Source : ROADMAP Feature 3, PLAN-REFONTE §6.6
   Config Rythmé : sélection piste (3 par défaut + import),
   sélection passages (startTime/endTime), mapping cadence→BPM
   en live pendant le run (le danseur devient DJ).
   ============================================================ */

import { router } from './router.js';
import { COUNTING_METRIC_VERSION } from './measurement-version.js';
import { renderChoicePills, rememberControlFocus } from './ui-controls.js';
import { renderChallengeConfig, renderChallengeOutcome, formatSessionDuration } from './vs-challenge.js';
import { state } from './state.js';
import { sampleTimestamp } from './motion-sample.js';
import { getRecord, getCalibrationForCamera, saveCalibration, saveSession, updateSession, saveVideo, trimVideos, metricKeyOf, getSettings } from './storage.js';
import { setSharedLm, getSharedLm, clearSharedLm } from './pose-share.js';
import {
  animateScore, renderArcadeRank, renderCoach, resetLiveCombo, updateLiveCombo
} from './result-effects.js';
import {
  video, overlay, closeCamera, cameraError, currentVisibleView, estimateLightLevel,
  startRec, paintRec, stopRec, releaseRecordingBlob,
  setLastLandmarks, drawSkeleton, drawGhostSkeleton, getCameraState
} from './video.js';
import { ghost } from './ghost.js';
import { open as openCamera, flip as nextCamera, withBusy } from './camera-controller.js';
import {
  counter, loadModel, detect, buildSignal
} from './modes.js';
import { magic } from './magic.js';
import { shareCard, shareVideo, shareVsChallenge } from './share.js';
import { calibrationFromCounter, needsRecalibration, calTimeoutElapsed, summarizeCalibrationCycles, baseCalibrationChecks, CAL_MIN_BODY_PX, isLightOk } from './calibration.js';
import {
  ensureCtx, TRACKS, playTrack, stopPlayback, fadeOut, setRate,
  cadenceToRate, rateToBpm, importUserTrack, earcon,
  createAudioCapture, markMovement, updateSilenceFade
} from './audio.js';
import { showToast } from './toast.js';
import { setVisibilityActive } from './visibility-pause.js';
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
import { setPwaSessionActive } from './pwa.js';
import { CAL, RUN } from './cal-constants.js';
import {
  finalizeSession, shareFeedback, epochFromPerf, sessionTiming, createPartialBodyTracker, renderPartialBody
} from './session-logic.js';

const MODE = 'rythme';
const FADE_OUT_S = 1.5;          // fondu de fin de musique
const STOP_AFTER_FADE_MS = 1600; // arrêt de la source juste après le fondu
const LIVE_CADENCE_IDLE_MS = 2000; // plus de cadence live après 2 s sans cycle

/* ---------- État Rythmé ---------- */

const rythme = {
  duration: 30000,
  trackId: 'pahu',
  loopStart: 0,
  loopEnd: 0,
  useLoop: false,
  userTrack: null,
  lastRate: 1,
  lastCadence: 0,
  audioIncluded: false,
  rateEl: null,
  bpmEl: null,
  waveEl: null,
  startAt: 0,          // MOD-18 : horloge monotone (performance.now)
  raf: null,
  fpsWindow: [],
  lastReplayUrl: null // P0 5.4 : Object URL replay (révoquée au remplacement/fermeture)
};

const $ = (s) => document.querySelector(s);
const isActiveMode = () => state.get().selectedMode === MODE;

/* ---------- Config Rythmé ---------- */

function resetLaunchButton() {
  const launchButton = $('#rythme-cta');
  if (launchButton) { launchButton.disabled = false; launchButton.removeAttribute('aria-busy'); }
}

function renderRythmeConfig() {
  resetLaunchButton();
  // §9.1 : record de la DURÉE courante (le track est un contexte musical :
  // même unité et même durée → scores comparables entre pistes).
  const rec = getRecord(MODE, metricKeyOf({ mode: MODE, duration: rythme.duration, metricVersion: COUNTING_METRIC_VERSION }));
  $('#rythme-record').textContent = rec > 0
    ? `Record : ${rec} fa’arapu · mesure v${COUNTING_METRIC_VERSION}`
    : `Pas encore de record · mesure v${COUNTING_METRIC_VERSION}`;
  renderTrackPills();
  renderLoopControls();
  renderRythmeDuration();
  renderRythmeMagic();
  renderChallengeConfig(MODE, renderRythmeConfig);
}

function setRythmeConfig({ duration } = {}) {
  if ([15000, 30000, 60000].includes(duration)) rythme.duration = duration;
}

/** Pill sélectionnable (UI-08 : aria-pressed reflète la sélection). */
function makePill(label, selected, onClick) {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'pill' + (selected ? ' selected' : '');
  b.setAttribute('aria-pressed', String(selected));
  b.textContent = label;
  b.addEventListener('click', onClick);
  return b;
}

function renderTrackPills() {
  const wrap = $('#rythme-track');
  if (!wrap) return;
  const restoreFocus = rememberControlFocus(wrap);
  wrap.innerHTML = '';
  for (const id of Object.keys(TRACKS)) {
    const t = TRACKS[id];
    const b = makePill(`${t.label} · ${t.bpm} BPM`, rythme.trackId === id, () => {
      rythme.trackId = id;
      rythme.loopStart = 0;
      rythme.loopEnd = 0;
      rythme.useLoop = false;
      renderTrackPills();
      renderLoopControls();
    });
    b.dataset.value = id;
    wrap.appendChild(b);
  }
  // Import utilisateur
  const importButton = makePill(
    rythme.userTrack ? `🎵 ${rythme.userTrack.name}` : '📁 Importer…',
    rythme.trackId === 'user',
    () => $('#rythme-file').click()
  );
  importButton.dataset.value = 'user';
  wrap.appendChild(importButton);

  // §8 : BPM de la piste utilisateur — « BPM estimé » assumé, ajustable par le danseur.
  if (rythme.trackId === 'user' && rythme.userTrack) {
    const row = document.createElement('div');
    row.className = 'rythme-bpm-row';
    const label = document.createElement('label');
    label.className = 'config-label';
    label.textContent = 'BPM estimé';
    label.htmlFor = 'rythme-bpm';
    const range = document.createElement('input');
    range.type = 'range';
    range.id = 'rythme-bpm';
    range.min = 60;
    range.max = 180;
    range.step = 1;
    range.value = rythme.userTrack.bpm || 100;
    const val = document.createElement('span');
    val.className = 'rythme-bpm-value';
    val.textContent = `${range.value} BPM`;
    range.addEventListener('input', () => {
      rythme.userTrack.bpm = Number(range.value);
      rythme.userTrack.bpmEstimated = false; // ajusté : l'étiquette « estimé » reste honnête
      val.textContent = `${range.value} BPM`;
    });
    row.append(label, range, val);
    wrap.appendChild(row);
  }
  restoreFocus();
}

function renderLoopControls() {
  const wrap = $('#rythme-loop');
  if (!wrap) return;
  const restoreFocus = rememberControlFocus(wrap);
  // Bouton "boucler un passage" — actif seulement si piste assez longue
  const isUser = rythme.trackId === 'user' && rythme.userTrack;
  wrap.innerHTML = '';
  const toggleBtn = document.createElement('button');
  toggleBtn.type = 'button';
  toggleBtn.dataset.value = 'loop';
  toggleBtn.className = 'btn-secondary';
  toggleBtn.textContent = rythme.useLoop ? 'Passage sélectionné ✓' : 'Sélectionner un passage';
  toggleBtn.setAttribute('aria-pressed', String(Boolean(rythme.useLoop)));
  toggleBtn.disabled = !isUser;
  toggleBtn.addEventListener('click', () => {
    rythme.useLoop = !rythme.useLoop;
    renderLoopControls();
  });
  wrap.appendChild(toggleBtn);

  if (rythme.useLoop && rythme.userTrack) {
    const dur = Math.round(rythme.userTrack.buffer.duration);
    const startInput = document.createElement('input');
    startInput.type = 'range';
    startInput.min = 0;
    startInput.max = Math.max(1, dur - 1);
    startInput.value = rythme.loopStart;
    startInput.setAttribute('aria-label', 'Début du passage (secondes)');
    startInput.addEventListener('input', () => {
      rythme.loopStart = Number(startInput.value);
      renderLoopInfo();
    });
    const endInput = document.createElement('input');
    endInput.type = 'range';
    endInput.min = 1;
    endInput.max = dur;
    endInput.value = rythme.loopEnd || dur;
    endInput.setAttribute('aria-label', 'Fin du passage (secondes)');
    endInput.addEventListener('input', () => {
      rythme.loopEnd = Number(endInput.value);
      renderLoopInfo();
    });
    wrap.appendChild(startInput);
    wrap.appendChild(endInput);
    renderLoopInfo();
  }
  restoreFocus();
}

function renderLoopInfo() {
  const el = $('#rythme-loop-info');
  if (!el) return;
  const s = rythme.loopStart;
  const e = rythme.loopEnd || (rythme.userTrack?.buffer?.duration ?? 0);
  el.textContent = `De ${s.toFixed(0)}s à ${e.toFixed(0)}s (${Math.max(1, e - s).toFixed(0)}s)`;
}

function renderRythmeDuration() {
  renderChoicePills($('#rythme-duration'),
    [15, 30, 60].map((d) => ({ value: d, label: `${d}s` })),
    (d) => rythme.duration === d * 1000,
    (d) => { rythme.duration = d * 1000; renderRythmeConfig(); });
}

function renderRythmeMagic() {
  const t = $('#rythme-magic');
  if (!t) return;
  t.setAttribute('aria-checked', String(rythme.magic));
}

/* ---------- Flux (réutilise le flow Challenge) ---------- */

// null | 'learning' | 'retrying' | 'done' | 'failed'
let calPhase = null;
const calHandles = { vfc: null, raf: null }; // handles rVFC/RAF (session-core)
let calStart = 0;
let calSessionToken = 0; // P0.B / MOD-04 : ignore callbacks d'une session précédente
let calReady = false;     // pose stable initiale obligatoire
let calReadySince = null;
let canHandsUpLaunch = false; // MOD-05 : départ mains levées seulement avec une calibration valide
let launching = false; // anti double-trigger du départ direct
let runRunning = false;   // P1.D : la boucle run tourne
let runFinishing = false;
let runFinishPromise = null;
let stopPlaybackTimer = null; // AUD-21 : arrêt différé de la musique après le fondu
let retryPinned = false; // MOD-01 : « Réessayer » reste visible après un échec
const rythmeCountdownTok = { value: 0 }; // P0 5.2 : annulation du countdown Rythmé (session-core)
const watchdogRef = { id: null };  // P2-3 : watchdog de fin de run (session-core)
const partialBody = createPartialBodyTracker(RUN.PARTIAL_BODY_MS); // MOD-11
let calCenter = null;     // centre du corps (check « still »)
let stillSince = null;
let handSince = null;
let lastLightSample = -Infinity;
let rythLowLightSince = null;
let rythFullBodyOkSince = null;
let rythFullBodyMissSince = null;

const isCalibrating = () => router.current === 'calibration'
  && (calPhase === 'learning' || calPhase === 'retrying');

function resetCalibrationTracking() {
  calReady = false;
  calReadySince = null;
  calCenter = null;
  stillSince = null;
  handSince = null;
  lastLightSample = -Infinity;
  rythLowLightSince = null;
  rythFullBodyOkSince = null;
  rythFullBodyMissSince = null;
}

/** AUD-21 : annule l'arrêt différé et coupe la musique immédiatement. */
function stopMusicNow() {
  if (stopPlaybackTimer) { clearTimeout(stopPlaybackTimer); stopPlaybackTimer = null; }
  stopPlayback();
}

/**
 * MOD-02 / AUD-02 : abandon unique du mode Rythmé (Back calibration/countdown/
 * run, changement de caméra en run, abandon de visibilité). MOD-04 : jeton.
 */
function abandonRythme({ closeCam = true } = {}) {
  calSessionToken++;
  rythmeCountdownTok.value++;
  stopCalLoop();
  if (runRunning) void stopRec().catch(() => {});
  runRunning = false;
  stopRythmeLoop();
  stopMusicNow();
  calPhase = null;
  retryPinned = false;
  launching = false;
  setVisibilityActive(false);
  setPwaSessionActive(false);
  resetLiveCombo();
  partialBody.reset();
  renderPartialBody(false);
  magic.setEnabled(false); // AUD-14
  magic.resetSmooth();
  $('#magic-live')?.classList.add('hidden');
  clearSharedLm();
  if (closeCam) closeCamera();
}

document.addEventListener('ori-visibility-resumed', (event) => {
  if (!isActiveMode()) return;
  const delta = Math.max(0, Number(event.detail?.delta) || 0);
  if (runRunning) {
    rythme.startAt += delta;
    counter.shiftClock?.(delta); // MOD-09 (I1)
    counter.resetTracking(); // trajet non observé pendant la pause
    markMovement();              // AUD-20 : fenêtre de grâce avant le fondu de silence
    coreStopRunLoop(rythme);
    startRythmeLoop();
  } else if (isCalibrating()) {
    calStart += delta;
    counter.shiftClock?.(delta);
    counter.resetTracking(); // trajet non observé pendant la pause
    resetCalibrationTracking(); // recadrage et immobilité à vérifier sur de nouvelles frames
    if (calPhase === 'learning') {
      stopCalLoop();
      startCalLoop();
    }
  } else if (router.current === 'countdown') {
    rythmeCountdownTok.value++;
    startRythmeCountdown();
  }
});
document.addEventListener('ori-visibility-abort', () => {
  if (!isActiveMode()) return;
  if (runRunning) {
    finishRythme({ interrupted: true });
  } else if (router.current === 'calibration' || router.current === 'countdown') {
    abandonRythme();
    router.show('home', { transition: 'back', replace: true });
    showToast('Session interrompue. Aucun score n’a été enregistré.');
  }
});
document.addEventListener('ori-analysis-error', () => {
  if (!isActiveMode()) return;
  if (runRunning) {
    finishRythme({ interrupted: true });
    return;
  }
  if (isCalibrating()) {
    stopCalLoop();
    calPhase = 'failed';
    setCalStatus('Analyse momentanément indisponible. Réessaie.', true);
  }
});
// MOD-03 : le CTA redevient actif à chaque retour sur l'écran de config Rythmé.
document.addEventListener('ori-route-changed', (event) => {
  if (event.detail?.screen === 'rythme-config' && isActiveMode() && !launching) resetLaunchButton();
});

function enterRythmeCalibration(replace = false) {
  // Réinitialisation complète (P0.B)
  stopCalLoop();
  calStart = 0;
  resetCalibrationTracking();
  retryPinned = false;
  canHandsUpLaunch = false;
  const token = ++calSessionToken;

  router.show('calibration', { transition: 'forward', replace });
  setVisibilityActive(true);
  calPhase = 'learning';
  counter.reset();
  counter.speed = 'standard';
  setCalStatus('Préparation…');
  updateCalSkip();
  $('#light-warning')?.classList.add('hidden');
  const progress = $('#cal-progress');
  if (progress) progress.textContent = `0/${CAL.TARGET_CYCLES}`;

  startCamera(token).then((res) => {
    if (token !== calSessionToken || router.current !== 'calibration') return; // session périmée
    if (res.error) return;                          // erreur déjà affichée
    if (res.cancelled) {                            // I2 : ouverture supplantée
      calPhase = 'failed';
      setCalStatus('Caméra interrompue. Réessaie.', true);
      return;
    }
    setCalStatus('Fais 3 fa’arapu naturels. On s’occupe du reste.');
    updateCalSkip();
    canHandsUpLaunch = hasValidCalibration();
    calStart = performance.now(); // P0-1 : même horloge que le tick caméra (rVFC)
    startCalLoop();
  });
}

/** Ouvre caméra + modèle. Retourne { ok } | { cancelled } (I2) | { error }. */
async function startCamera(token) {
  const current = () => token === calSessionToken;
  try {
    const res = await openCamera();
    if (res?.cancelled || !current()) return { cancelled: true };
    attachVideo();
    await loadModel((msg) => { if (current()) setCalStatus(msg); });
    if (!current()) return { cancelled: true };
    return { ok: true };
  } catch (e) {
    const err = cameraError(e);
    const msg = `${err.title} — ${err.text}`;
    if (current()) {
      setVisibilityActive(false);
      closeCamera();
      setCalStatus(msg, true);
      calPhase = 'failed';
    }
    return { error: msg };
  }
}

function attachVideo() {
  coreAttachVideo(video, overlay);
}

/** Affiche la caméra live sur le stage du run. */
function attachVideoToStage() {
  coreAttachVideoToStage(video, overlay, { withOverlay: true });
}

/** Ancre les émojis magiques sur la même surface (transform) que la vidéo du run-stage. */
function updateMagicSurface() {
  coreUpdateMagicSurface();
}

/** Dessine le squelette sur l'overlay canvas (calibration et run). */
function drawOverlay(isCalibrating = false) {
  const lm = getSharedLm();
  if (!overlay) return;
  const host = overlay.parentElement;
  if (!host) return;
  const r = host.getBoundingClientRect();
  if (!r.width || !r.height) return;
  const d = Math.min(devicePixelRatio || 1, 2);
  const pw = Math.round(r.width * d);
  const ph = Math.round(r.height * d);
  if (overlay.width !== pw) overlay.width = pw;
  if (overlay.height !== ph) overlay.height = ph;
  const ctx = overlay.getContext('2d');
  ctx.setTransform(d, 0, 0, d, 0, 0);
  ctx.clearRect(0, 0, r.width, r.height);
  if (!lm) return;
  drawSkeleton(ctx, lm, {
    sourceWidth: video.videoWidth,
    sourceHeight: video.videoHeight,
    width: r.width,
    height: r.height,
    fit: getCameraState().fit || 'cover',
    mirrored: false
  }, { isCalibrating });

  // Silhouette fantôme (Mode Ghost)
  if (runRunning) {
    const elapsedSec = (performance.now() - rythme.startAt) / 1000;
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

function setCalStatus(msg, isErr = false) {
  const el = $('#cal-status');
  if (!el) return;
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

function startCalLoop() {
  coreStartCalLoop(tickCal, () => calPhase === 'learning' || calPhase === 'done', calHandles);
}

function stopCalLoop() {
  coreStopCalLoop(calHandles);
}

function tickCal(t) {
  const res = detect(t);
  const lm = res?.landmarks;
  setSharedLm(lm);
  drawOverlay(true);
  if (!lm) {
    if (calPhase !== 'learning') return;
    calReady = false;
    calReadySince = null;
    stillSince = null;
    calCenter = null;
    handSince = null;
    setCalStatus('Recule un peu pour voir tout ton corps.');
    return;
  }
  const sig = buildSignal(lm, res.worldLandmarks, currentVisibleView());
  if (!sig) {
    if (calPhase !== 'learning') return;
    calReady = false;
    calReadySince = null;
    return;
  }
  const { signalA, signalB, visMin, visAvg, inFrame, deg, fullBodyFramed } = sig;

  // P1-10 : mêmes préconditions que Challenge (lumière + taille + cadrage complet)
  const base = baseCalibrationChecks(sig) || { pose: visMin > 0.5, angle: deg <= 35, frame: inFrame, size: (sig.bodyPx || 0) >= CAL_MIN_BODY_PX };
  // Échantillonnage lumière FPS-indépendant (2 Hz)
  if (t - lastLightSample >= CAL.LIGHT_SAMPLE_MS) {
    lastLightSample = t;
    const lightInfo = estimateLightLevel(currentVisibleView());
    if (lightInfo) {
      const lightOk = isLightOk(lightInfo);
      base.light = lightOk;
      if (!lightOk) { if (rythLowLightSince === null) rythLowLightSince = t; }
      else rythLowLightSince = null;
    } else {
      base.light = true;
      rythLowLightSince = null;
    }
  } else {
    base.light = rythLowLightSince === null;
  }
  // Avertissement « lumière faible » après 2 s continues (#light-warning, I5)
  $('#light-warning')?.classList.toggle('hidden',
    !(rythLowLightSince !== null && t - rythLowLightSince > CAL.LOW_LIGHT_WARNING_MS));
  // Cadrage complet FPS-indépendant
  if (fullBodyFramed) {
    if (rythFullBodyOkSince === null) rythFullBodyOkSince = t;
    rythFullBodyMissSince = null;
  } else {
    if (rythFullBodyMissSince === null) rythFullBodyMissSince = t;
    if (t - rythFullBodyMissSince >= CAL.FULLBODY_MISS_MS) rythFullBodyOkSince = null;
  }
  const bodyFramedStable = rythFullBodyOkSince !== null && t - rythFullBodyOkSince >= CAL.FULLBODY_STABLE_MS;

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
      stillSince = t;
    }
    calCenter = sc;
  } else {
    stillSince = null;
  }
  const toggles = {
    pose: base.pose,
    angle: base.angle,
    frame: base.frame,
    light: base.light !== false,
    still: stillSince !== null && t - stillSince >= CAL.STILL_MS,
    size: base.size
  };
  for (const [k, v] of Object.entries(toggles)) {
    const el = document.querySelector(`[data-check="${k}"]`);
    if (el) el.classList.toggle('ok', v);
  }

  // Précondition stricte : visibilité, cadrage, angle puis stabilité initiale.
  if (!(toggles.pose && toggles.frame && toggles.angle)) {
    calReady = false;
    calReadySince = null;
    stillSince = null;
    handSince = null;
    calCenter = null;
    setCalStatus(!toggles.pose ? 'Améliore la lumière et garde tout le corps visible.'
      : !toggles.frame ? 'Recule un peu pour garder pieds et épaules dans le cadre.'
        : 'Place-toi davantage face à la caméra.');
    return;
  }
  if (!toggles.light) {
    setCalStatus('Lumière insuffisante ou contre-jour. Éclaire mieux ton visage.');
    return;
  }
  if (!toggles.size) {
    setCalStatus('Rapproche-toi : ton corps est trop petit dans l’image pour une calibration fiable.');
    return;
  }
  if (!bodyFramedStable) {
    setCalStatus('Recule-toi un peu pour voir les pieds et la tête.');
  }
  // Hands-Free Launch FPS-indépendant — MOD-05 : même garde que « cal-skip ».
  const handsUp = lm[15] && lm[16] && lm[0] &&
    lm[15].y < lm[0].y && lm[16].y < lm[0].y &&
    (lm[15].visibility ?? 1) > 0.4 && (lm[16].visibility ?? 1) > 0.4;
  if (handsUp && calPhase === 'learning') {
    if (handSince === null) handSince = t;
    if (t - handSince >= CAL.HANDS_UP_MS) {
      handSince = null;
      if (canHandsUpLaunch && hasValidCalibration()) {
        setCalStatus('🙌 Mains levées ! Lancement immédiat…');
        startRythmeCountdown();
        return;
      }
      setCalStatus('Calibration requise : fais d’abord 3 fa’arapu amples.');
    }
  } else {
    handSince = null;
  }

  const handsHint = canHandsUpLaunch ? ' ou lève les 2 mains 🙌 pour lancer' : '';
  if (!calReady) {
    if (!toggles.still) {
      setCalStatus(`Reste immobile${handsHint}.`);
      calReadySince = null;
      return;
    }
    calReady = true;
    calReadySince = t;
    // MOD-01 : le délai de calibration ne court qu'une fois le cadrage valide.
    calStart = t;
    setCalStatus(`Fais 3 fa’arapu amples${handsHint}.`);
  }
  if (calReadySince === null) calReadySince = t;
  if (t - calReadySince < CAL.VALID_MS) return;

  if (res.cached || calPhase !== 'learning') return;
  counter.push(sampleTimestamp(res, t), signalA, signalB, visAvg, true);

  const n = counter.cycles.length;
  const el = $('#cal-progress');
  if (el) el.textContent = `${Math.min(n, CAL.TARGET_CYCLES)}/${CAL.TARGET_CYCLES}`;
  const shouldFinalize = n >= CAL.TARGET_CYCLES
    || (n >= CAL.MIN_CYCLES && calTimeoutElapsed(t, calStart, CAL.EARLY_FINALIZE_MS));
  if (shouldFinalize) {
    calPhase = 'done';
    const summary = summarizeCalibrationCycles(counter.cycles);
    if (!summary.ok) {
      calPhase = 'failed';
      setCalStatus('Mouvements trop irréguliers. Recommence plus lentement et plus amplement.', true);
      const failTok = calSessionToken;
      setTimeout(() => {
        if (failTok === calSessionToken && router.current === 'calibration') enterRythmeCalibration(true);
      }, CAL.IRREGULAR_RETRY_MS);
      return;
    }
    counter.setCalibration(summary.amplitude);
    // P2-2 : calibration schemaVersion 2 (cameraKey + quality) comme Challenge
    saveCalibration(calibrationFromCounter(counter, getCameraState(), summary));
    setCalStatus('Calibration réussie ! Lancement…');
    const okToken = calSessionToken;
    setTimeout(() => {
      if (okToken !== calSessionToken || router.current !== 'calibration') return; // session périmée
      startRythmeCountdown();
    }, CAL.SUCCESS_DELAY_MS);
  } else if (calTimeoutElapsed(t, calStart) && n < CAL.MIN_CYCLES) {
    // MOD-01 : boucle relancée après le délai ; « Réessayer » reste visible.
    calPhase = 'retrying';
    retryPinned = true;
    setCalStatus('Aucun mouvement détecté. Répète les fa’arapu plus amples.', true);
    const reToken = calSessionToken;
    setTimeout(() => {
      if (reToken !== calSessionToken || router.current !== 'calibration' || calPhase !== 'retrying') return;
      calPhase = 'learning';
      counter.reset();
      resetCalibrationTracking();
      calStart = performance.now(); // réarmé de nouveau quand le cadrage redevient valide
      setCalStatus('Fais 3 fa’arapu naturels. On s’occupe du reste.');
      stopCalLoop();
      startCalLoop();
    }, CAL.NO_MOVE_RETRY_MS);
  }
}

function startRythmeCountdown() {
  stopCalLoop();
  calPhase = 'done';
  router.show('countdown', { transition: 'forward', replace: true });
  coreStartCountdown({ mode: MODE, onGo: startRythmeRun, tokenRef: rythmeCountdownTok });
}

/* ---------- Run Rythmé (le danseur est DJ) ---------- */

function startRythmeWatchdog() {
  // P2-3 : watchdog de fin de run (le timer ne doit pas dépendre des frames).
  // MOD-18 : départ monotone converti pour le calcul Date.now() - startAt.
  startWatchdog({
    startAt: () => epochFromPerf(rythme.startAt),
    duration: () => rythme.duration,
    isRunning: () => runRunning,
    onFinish: () => finishRythme(),
    ref: watchdogRef
  });
}

function baseBpmOf(trackId) {
  return trackId === 'user' ? (rythme.userTrack?.bpm || 100) : (TRACKS[trackId]?.bpm || 100);
}

function startRythmeRun() {
  router.show('run', { transition: 'forward', replace: true });
  attachVideoToStage();
  const label = $('#run-label');
  if (label) label.textContent = "FA'ARAPU";
  calPhase = null;
  rythme.startAt = performance.now();
  counter.reset(rythme.startAt);
  counter.speed = 'standard';
  rythme.fpsWindow = [];
  rythme.lastRate = 1;
  rythme.lastCadence = 0;
  partialBody.reset();
  renderPartialBody(false);
  // AUD-21 : un arrêt différé d'une session précédente ne doit pas couper celle-ci.
  if (stopPlaybackTimer) { clearTimeout(stopPlaybackTimer); stopPlaybackTimer = null; }

  const cal = getCalibrationForCamera(getCameraState());
  if (cal?.calAmp) counter.setCalibration(cal.calAmp);

  // Lancer la musique
  ensureCtx();
  const start = rythme.useLoop ? rythme.loopStart : 0;
  const end = rythme.useLoop ? rythme.loopEnd : 0;
  const trackId = rythme.trackId === 'user' ? 'user' : rythme.trackId;
  // §5.8/§8 : vérifier le retour de playTrack — un échec audio donne une session
  // silencieuse explicitement signalée. AUD-05 : pas d'alerte si le son est coupé
  // volontairement dans les réglages (le silence est alors attendu).
  const audioOk = playTrack(trackId, { start, end, rate: 1 });
  if (!audioOk && getSettings().sound !== false) {
    showToast('Audio indisponible — session silencieuse');
  }
  markMovement(); // fenêtre de grâce 2s avant le 1er fade de silence
  earcon('go');

  // Mode Magique : activable en Rythmé (défaut ON, bouton live visible)
  setupMagicLive();
  magic.resetSmooth(); // AUD-14 : pas de lissage hérité d'un run précédent
  magic.setEnabled(rythme.magic);
  magic.setFunBoost(false);
  updateMagicSurface();

  // Éléments BPM — §8 : piste utilisateur → « BPM estimé » assumé, jamais un faux 100 silencieux.
  rythme.rateEl = $('#run-bpm');
  if (rythme.rateEl) {
    const isUser = rythme.trackId === 'user';
    rythme.rateEl.textContent = `${baseBpmOf(trackId)} BPM${isUser ? ' estimé' : ''}`;
    rythme.rateEl.classList.remove('hidden');
  }
  const wave = $('#run-wave');
  if (wave) wave.classList.remove('hidden');

  // P0 audit §18-7 : la piste audio est ajoutée au replay si la musique a démarré.
  const recordingState = startRec(audioOk ? createAudioCapture() : null);
  rythme.audioIncluded = Boolean(recordingState?.audioIncluded);
  if (audioOk && !rythme.audioIncluded) {
    showToast('Le replay sera sans audio : capture audio indisponible sur ce navigateur.');
  }

  runRunning = true;      // P1.D : cycle de vie boucle run
  setPwaSessionActive(true);
  runFinishing = false;
  resetLiveCombo();
  ghost.init(MODE, metricKeyOf({ mode: MODE, duration: rythme.duration, metricVersion: COUNTING_METRIC_VERSION }), rythme.duration);
  setVisibilityActive(true);
  startRythmeLoop();
  startRythmeWatchdog();
}

function startRythmeLoop() {
  coreStartRunLoop({ tick: tickRythme, isRunning: () => runRunning, handles: rythme });
}

function stopRythmeLoop() {
  coreStopRunLoop(rythme, watchdogRef);
}

function getRythmeFps(t) {
  return fpsFrom(rythme.fpsWindow, t);
}

function liveCadence(t = performance.now()) {
  const cycles = counter.cycles;
  if (cycles.length < 2) return 0;
  if (counter.last && t - counter.last > LIVE_CADENCE_IDLE_MS) return 0;
  const last = cycles.slice(-3).map((c) => c.iv).filter(Boolean);
  if (!last.length) return 0;
  const avgIv = last.reduce((s, x) => s + x, 0) / last.length;
  return 1000 / avgIv; // tours/s
}

function tickRythme(t) {
  const fps = getRythmeFps(t);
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
    // P1-06 : garde visibilité minimale en run sans bloquer timer/audio/paintRec
    const sampleT = sampleTimestamp(res, t);
    if (visOk && !res.cached && sampleT >= rythme.startAt && sampleT <= rythme.startAt + rythme.duration) {
      const out = counter.push(sampleT, sig.signalA, sig.signalB, sig.visAvg, false);
      hit = out.hit;
      p2p = out.p2p;
    }

    // P0-5 : surface magique réessayée tant que la vidéo n'a pas de dimensions
    if (video.videoWidth > 0 && !magic.hasTransform) updateMagicSurface();

    // AUD-16 : déclencheurs gestuels magiques seulement sur une pose fraîche.
    if (magic.enabled && visOk && !res.cached) {
      magic.processLandmarks(lm);
    }
  }
  if (!res?.cached && !visOk) counter.resetTracking();
  // MOD-11 : comptage suspendu (visibilité insuffisante) → indicateur visible.
  renderPartialBody(partialBody.update(nowPerf, visOk));

  // Squelette et Ghost sur l'overlay live
  drawOverlay();

  // Score
  const count = counter.count;
  const scoreEl = $('#run-score');
  if (scoreEl) scoreEl.textContent = String(count);
  const curElapsed = Math.max(1, (nowPerf - rythme.startAt) / 1000);
  updateLiveCombo({ count, cadence: count / curElapsed });

  // Mode Magique : spawn sur roulement (intensité cadence)
  if (magic.enabled && lm && hit) {
    const intensity = Math.min(5, Math.max(1, Math.round(p2p / (counter.calAmp || 0.05))));
    magic.trigger(lm[23], intensity);
  }

  // Timer (MOD-18 : horloge monotone)
  const remain = Math.max(0, rythme.duration - (nowPerf - rythme.startAt));
  const timer = $('#run-timer');
  if (timer) {
    timer.textContent = (remain / 1000).toFixed(1) + 's';
    timer.classList.toggle('warning', remain < RUN.TIMER_WARNING_MS && remain >= RUN.TIMER_DANGER_MS);
    timer.classList.toggle('danger', remain < RUN.TIMER_DANGER_MS);
  }

  // Mapping cadence → BPM live (le danseur est DJ) + fade de silence (§9 audit)
  const cad = liveCadence(t);
  if (hit) {
    // L'estimation de cadence peut survivre 2 s à son dernier cycle. Elle
    // ne prouve pas un nouveau mouvement et ne doit pas retarder le silence.
    markMovement(sampleTimestamp(res, t));
  }
  if (cad > 0) {
    const rate = cadenceToRate(cad);
    setRate(rate, { smooth: 0.2 });
    rythme.lastRate = rate;
    rythme.lastCadence = cad;
    if (rythme.rateEl) {
      const isUser = rythme.trackId === 'user';
      rythme.rateEl.textContent = `${rateToBpm(baseBpmOf(rythme.trackId), rate)} BPM${isUser ? ' (estimé)' : ''} · ${rate.toFixed(2)}×`;
    }
  }
  // 2 s sans nouveau cycle observé → fade en 1,5 s.
  updateSilenceFade(t);

  paintRec({ landmarks: lm, count, startAt: epochFromPerf(rythme.startAt, nowPerf), duration: rythme.duration, fps, label: "FA'ARAPU · Rythmé" });

  if (remain <= 0) finishRythme();
}

/* ---------- Fin / Résultat ---------- */

function setupMagicLive() {
  coreSetupMagicLive(rythme.magic);
}

/**
 * Finalisation unique et idempotente (timer, Stop, Back, erreur).
 * I4 / DAT-01 / MOD-06 / DAT-09 : stopRec → résultat → saveSession (attendu)
 * → vidéo → rendu → navigation ; setPwaSessionActive(false) en finally.
 */
function finishRythme({ interrupted = false } = {}) {
  if (runFinishing) return runFinishPromise;
  runFinishing = true;
  runRunning = false;
  resetLiveCombo();
  setVisibilityActive(false);
  stopRythmeLoop();
  partialBody.reset();
  renderPartialBody(false);
  const timing = sessionTiming(rythme.startAt, rythme.duration);
  const m = counter.metrics(rythme.startAt + timing.elapsedDuration);
  const runKey = metricKeyOf({ mode: MODE, duration: rythme.duration, metricVersion: COUNTING_METRIC_VERSION });
  // §9.1 : record de la clé du run, lu AVANT la sauvegarde.
  const recBefore = getRecord(MODE, runKey);

  runFinishPromise = finalizeSession({
    interrupted,
    stopRecording: () => stopRec(),
    onInterrupted: () => {
      stopMusicNow();
      magic.setEnabled(false);
      closeCamera();
      showToast('Session interrompue. Aucun score n’a été enregistré.');
      router.show('home', { transition: 'back' });
    },
    buildResult: (blob) => {
      rythme.result = {
        id: String(Date.now()), // ID commun vidéo + session (replay dans l'Historique)
        mode: MODE,
        score: m.count,
        metric: 'count',
        metricVersion: COUNTING_METRIC_VERSION,
        count: m.count,
        peak: m.peak,
        avg: m.avg,
        cadence: m.avg,
        reg: m.reg,
        recordBreak: timing.completed && m.count > 0 && m.count > recBefore,
        duration: rythme.duration,
        ...timing,
        date: new Date().toISOString(),
        track: rythme.trackId,
        metricKey: runKey,
        audioIncluded: rythme.audioIncluded,
        blob
      };
      return rythme.result;
    },
    persist: (r) => saveSession({
      id: r.id,
      mode: MODE,
      score: r.score,
      count: r.count,
      peak: r.peak,
      pointsFun: 0,
      cadence: r.avg,
      regularity: r.reg,
      duration: r.duration,
      elapsedDuration: r.elapsedDuration,
      completed: r.completed,
      date: r.date,
      recordBreak: r.recordBreak,
      metric: 'count',
      metricVersion: r.metricVersion,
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
      fadeOut(FADE_OUT_S);
      earcon('fin');
      // AUD-17 : plus d'explosion finale — le canvas magique du run-stage est
      // masqué dès l'affichage du résultat (invisible par construction).
      magic.setEnabled(false);
      $('#magic-live')?.classList.add('hidden');
      // P0 5.4 : fermer la caméra AVANT d'afficher Résultat.
      closeCamera();
      // §5.4 : arrêter la source APRÈS le fade — AUD-21 : minuterie mémorisée,
      // annulée à la sortie du résultat ou au démarrage d'un nouveau run.
      if (stopPlaybackTimer) clearTimeout(stopPlaybackTimer);
      stopPlaybackTimer = setTimeout(() => { stopPlaybackTimer = null; stopPlayback(); }, STOP_AFTER_FADE_MS);
      renderRythmeResult(r);
    },
    show: () => router.show('result', { transition: 'forward', replace: true }),
    onError: (error, r) => {
      stopMusicNow();
      magic.setEnabled(false);
      closeCamera();
      showToast('La session n’a pas pu être enregistrée correctement.');
      if (r) {
        try {
          renderRythmeResult(r);
          router.show('result', { transition: 'forward', replace: true });
          return;
        } catch { /* rendu impossible → accueil */ }
      }
      router.show('home', { transition: 'back' });
    },
    release: () => setPwaSessionActive(false)
  });
  return runFinishPromise;
}

function renderRythmeResult(r) {
  renderChallengeOutcome(r);
  $('#result-score').textContent = '0';
  animateScore(r.score);
  renderArcadeRank(r);
  renderCoach({ ...r, recordBreak: r.recordBreak, reg: r.reg });
  $('#result-label').textContent = 'fa’arapu';
  $('#result-record').classList.toggle('hidden', !r.recordBreak);
  const cadenceLabel = $('#result-cadence')?.previousElementSibling;
  const regLabel = $('#result-regularite')?.previousElementSibling;
  if (cadenceLabel) cadenceLabel.textContent = 'Cadence';
  if (regLabel) regLabel.textContent = 'Régularité';
  $('#result-cadence').textContent = `${r.avg.toFixed(1)} tours/s`;
  $('#result-regularite').textContent = `${Math.round(r.reg * 100)} %`;
  $('#result-mode').textContent = `Rythmé · ${TRACKS[r.track]?.label ?? 'Musique'}`;
  $('#result-tempo').textContent = formatSessionDuration(r);
  $('#result-audio').textContent = r.audioIncluded ? 'Inclus' : 'Vidéo seule';

  const wrap = $('#result-replay');
  if (r.blob) {
    const v = $('#replay-video');
    // P0 5.4 : révoquer l'ancienne Object URL avant d'en créer une nouvelle
    if (rythme.lastReplayUrl) URL.revokeObjectURL(rythme.lastReplayUrl);
    rythme.lastReplayUrl = URL.createObjectURL(r.blob);
    v.src = rythme.lastReplayUrl;
    v.loop = getSettings().loopVideo !== false;
    wrap.classList.remove('hidden');
    $('#result-replay-empty')?.classList.add('hidden');
  } else {
    wrap.classList.add('hidden');
    $('#result-replay-empty')?.classList.remove('hidden');
  }
}

/* ---------- Actions ---------- */

/** MOD-04 : départ direct — jeton + écran vérifiés après chaque await ; I2. */
async function onRythmeLancer(event) {
  const launchButton = event?.currentTarget;
  if (launching) return;
  if (launchButton) { launchButton.disabled = true; launchButton.setAttribute('aria-busy', 'true'); }
  // P0-3 : calibration absente OU invalide pour la caméra courante → calibrer
  const cal = getCalibrationForCamera(getCameraState());
  if (needsRecalibration(cal, getCameraState())) {
    if (cal) showToast('Caméra changée — recalibration nécessaire.');
    enterRythmeCalibration(); // MOD-03 : le CTA sera réactivé au retour sur la config
    return;
  }
  // Départ direct : on ouvre quand même caméra + modèle avant le countdown
  launching = true;
  const token = ++calSessionToken;
  try {
    const res = await startCamera(token);
    if (token !== calSessionToken) return;
    if (router.current !== 'rythme-config' || !isActiveMode()) {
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
    startRythmeCountdown();
  } finally {
    launching = false;
    if (router.current === 'rythme-config') resetLaunchButton();
  }
}

async function onFlipCamera() {
  let res;
  try {
    res = await withBusy([$('#cal-flip'), $('#run-flip')], () => nextCamera());
  } catch (e) {
    const err = cameraError(e);
    if (router.current === 'calibration') {
      calPhase = 'failed';
      stopCalLoop();
    }
    setCalStatus(`${err.title} — ${err.text}`, true);
    return;
  }
  if (!res || res.cancelled) return; // bascule déjà en cours ou supplantée
  if (router.current === 'run') {
    abandonRythme({ closeCam: false }); // MOD-02 : abandon commun (la nouvelle caméra reste ouverte)
    showToast('Caméra changée — recalibration nécessaire.');
    enterRythmeCalibration(true);
  } else if (router.current === 'calibration') {
    enterRythmeCalibration(true);
  }
}

/** Révoque l'Object URL du replay Rythmé (critère 12). Appelé sur tous les
 *  chemins de sortie du résultat (home, back matériel). */
function releaseRythmeReplay() {
  if (rythme.lastReplayUrl) {
    URL.revokeObjectURL(rythme.lastReplayUrl);
    rythme.lastReplayUrl = null;
    const v = $('#replay-video');
    if (v) v.src = '';
  }
  // P4 : résultat quitté — libérer le doublon du blob enregistré et la
  // référence du résultat (la vidéo vit déjà en IndexedDB).
  releaseRecordingBlob();
  rythme.result = null;
}

/** DAT-18 : `shared` uniquement pour un vrai partage système. */
async function onShare(kind, action) {
  if (!rythme.result) return;
  try {
    const res = await action(rythme.result);
    const fb = shareFeedback(res, kind);
    if (fb.shared) updateSession(rythme.result.id, { shared: true });
    if (fb.message) showToast(fb.message);
  } catch {
    showToast(kind === 'vs' ? 'Impossible de générer le lien de défi.'
      : kind === 'video' ? 'Impossible de partager ce replay vidéo.'
        : 'Impossible de préparer la carte de partage.');
  }
}

function initRythme() {
  // Garde de mode : ne s'exécute que si le mode actif est Rythmé
  const guarded = (fn) => (...a) => {
    if (!isActiveMode()) return;
    fn(...a);
  };

  rythme.duration = 30000;
  rythme.magic = true; // défaut ON (CDC §13.2)
  $('#rythme-back')?.addEventListener('click', guarded(() => router.back()));
  $('#rythme-cta')?.addEventListener('click', guarded(onRythmeLancer));
  $('#rythme-magic')?.addEventListener('click', guarded(() => {
    rythme.magic = !rythme.magic;
    renderRythmeMagic();
  }));
  $('#rythme-file')?.addEventListener('change', guarded(async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.disabled = true;
    e.target.setAttribute('aria-busy', 'true');
    try {
      const track = await importUserTrack(file);
      if (track) {
        rythme.userTrack = track;
        rythme.trackId = 'user';
        renderTrackPills();
        renderLoopControls();
        earcon('ok');
      }
    } catch (err) {
      earcon('error');
      const el = $('#rythme-file-msg');
      if (el) el.textContent = err?.code === 'ERR_AUDIO_DECODE'
        ? err.message
        : `Import audio impossible : ${err?.message || 'fichier non lisible.'}`;
    } finally {
      e.target.disabled = false;
      e.target.removeAttribute('aria-busy');
      e.target.value = '';
    }
  }));

  // Boutons partagés (calibration / run / résultat) — mêmes IDs que Challenge
  $('#cal-retry')?.addEventListener('click', guarded(() => {
    closeCamera();
    enterRythmeCalibration(true); // remplace l'écran courant : pile bornée
  }));
  $('#cal-skip')?.addEventListener('click', guarded(() => {
    // P0-3 : skip autorisé seulement si la calib est valide pour la caméra courante
    if (hasValidCalibration()) {
      startRythmeCountdown();
    } else {
      setCalStatus('Calibration requise au premier lancement.', true);
    }
  }));
  $('#cal-flip')?.addEventListener('click', guarded(onFlipCamera));
  // Le nettoyage (abandon) est fait par le hook onBack('calibration').
  $('#cal-back')?.addEventListener('click', guarded(() => router.back()));
  // Nettoyage quand on quitte le flux par back (bouton matériel / geste / UI)
  router.onBack('calibration', guarded(() => abandonRythme()));
  router.onBack('rythme-config', guarded(() => { calSessionToken++; })); // MOD-04
  router.onBack('countdown', guarded(() => abandonRythme()));
  router.onBack('run', guarded(() => abandonRythme()));
  router.onBack('result', guarded(() => {
    closeCamera();
    stopMusicNow();
    releaseRythmeReplay(); // P0 §10 : révoquer l'Object URL du replay à la fermeture
  }));
  $('#run-stop')?.addEventListener('click', guarded(() => {
    stopRythmeLoop();
    finishRythme();
  }));
  $('#run-flip')?.addEventListener('click', guarded(onFlipCamera));
  $('#magic-live')?.addEventListener('click', guarded(() => {
    rythme.magic = !rythme.magic;
    magic.setEnabled(rythme.magic);
    $('#magic-live').setAttribute('aria-checked', String(rythme.magic));
  }));
  $('#result-retry')?.addEventListener('click', guarded(() => {
    releaseRythmeReplay();
    closeCamera();
    stopMusicNow();
    enterRythmeCalibration(true);
  }));
  $('#result-home')?.addEventListener('click', guarded(() => {
    releaseRythmeReplay(); // critère 12 : zéro URL orpheline (show() direct ≠ onBack)
    closeCamera();
    stopMusicNow();
    router.show('home', { transition: 'back' });
  }));

  $('#share-card')?.addEventListener('click', guarded(() => onShare('card', shareCard)));
  $('#share-vs')?.addEventListener('click', guarded(() => onShare('vs', shareVsChallenge)));
  $('#share-video')?.addEventListener('click', guarded(() => onShare('video', (r) => shareVideo(r.blob))));
  $('#replay-play')?.addEventListener('click', guarded(() => {
    const v = $('#replay-video');
    if (!v.src) return;
    if (v.paused) v.play();
    else v.pause();
  }));

  // P1-5 : recalcule la surface magique quand le layout change (rotation, barre d'adresse)
  window.addEventListener('resize', guarded(() => {
    updateMagicSurface();
    magic.resize();
  }));
}

export { initRythme, renderRythmeConfig, setRythmeConfig, stopPlayback };
