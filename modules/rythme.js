/* ============================================================
   ORI-CHALLENGE — RYTHMÉ (Feature 3)
   Source : ROADMAP Feature 3, PLAN-REFONTE §6.6
   Config Rythmé : sélection piste (3 par défaut + import),
   sélection passages (startTime/endTime), mapping cadence→BPM
   en live pendant le run (le danseur devient DJ).
   ============================================================ */

import { router } from './router.js';
import { state } from './state.js';
import { getRecord, getCalibrationForCamera, saveCalibration, saveSession, updateSession, get, set, saveVideo, trimVideos, metricKeyOf, getSettings } from './storage.js';
import { setSharedLm, getSharedLm, clearSharedLm } from './pose-share.js';
import {
  animateScore, renderArcadeRank, renderCoach, resetLiveCombo, updateLiveCombo, triggerHaptic
} from './result-effects.js';
import {
  video, overlay, closeCamera, cameraError, currentVisibleView, estimateLightLevel,
  startRec, paintRec, stopRec, releaseRecordingBlob,
  setLastLandmarks, drawSkeleton, drawGhostSkeleton, getCameraState
} from './video.js';
import { ghost } from './ghost.js';
import { open as openCamera, flip as nextCamera, withBusy } from './camera-controller.js';
import {
  counter, speedProfiles, tempos, loadModel, detect, buildSignal
} from './modes.js';
import { magic } from './magic.js';
import { shareCard, shareVideo, shareVsChallenge } from './share.js';
import { calibrationFromCounter, needsRecalibration, calTimeoutElapsed, summarizeCalibrationCycles, baseCalibrationChecks, CAL_MIN_BODY_PX, isLightOk } from './calibration.js';
import {
  ensureCtx, TRACKS, playTrack, stopPlayback, fadeOut, setRate,
  cadenceToRate, rateToBpm, importUserTrack, earcon,
  createAudioCapture, markMovement, updateSilenceFade, resumeAudioFromMovement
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

/* ---------- État Rythmé ---------- */

const rythme = {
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
  raf: null,
  fpsWindow: [],
  lastReplayUrl: null // P0 5.4 : Object URL replay (révoquée au remplacement/fermeture)
};

const $ = (s) => document.querySelector(s);

/* ---------- Config Rythmé ---------- */

function renderRythmeConfig() {
  const launchButton = $('#rythme-cta');
  if (launchButton) { launchButton.disabled = false; launchButton.removeAttribute('aria-busy'); }
  // §9.1 : record de la DURÉE courante (le track est un contexte musical :
  // même unité et même durée → scores comparables entre pistes).
  const rec = getRecord('rythme', metricKeyOf({ mode: 'rythme', duration: rythme.duration }));
  $('#rythme-record').textContent = rec > 0 ? `Record : ${rec}` : 'Pas encore de record';
  renderTrackPills();
  renderLoopControls();
  renderRythmeDuration();
  renderRythmeMagic();
}

function renderTrackPills() {
  const wrap = $('#rythme-track');
  if (!wrap) return;
  wrap.innerHTML = '';
  for (const id of Object.keys(TRACKS)) {
    const t = TRACKS[id];
    const b = document.createElement('button');
    b.className = 'pill' + (rythme.trackId === id ? ' selected' : '');
    b.textContent = `${t.label} · ${t.bpm} BPM`;
    b.dataset.value = id;
    b.addEventListener('click', () => {
      rythme.trackId = id;
      rythme.loopStart = 0;
      rythme.loopEnd = 0;
      rythme.useLoop = false;
      renderTrackPills();
      renderLoopControls();
    });
    wrap.appendChild(b);
  }
  // Import utilisateur
  const imp = document.createElement('button');
  imp.className = 'pill' + (rythme.trackId === 'user' ? ' selected' : '');
  imp.textContent = rythme.userTrack ? `🎵 ${rythme.userTrack.name}` : '📁 Importer…';
  imp.addEventListener('click', () => $('#rythme-file').click());
  wrap.appendChild(imp);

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
}

function renderLoopControls() {
  const wrap = $('#rythme-loop');
  if (!wrap) return;
  // Bouton "boucler un passage" — actif seulement si piste assez longue
  const isUser = rythme.trackId === 'user' && rythme.userTrack;
  wrap.innerHTML = '';
  const toggleBtn = document.createElement('button');
  toggleBtn.className = 'btn-secondary';
  toggleBtn.textContent = rythme.useLoop ? 'Passage sélectionné ✓' : 'Sélectionner un passage';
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
    startInput.addEventListener('input', () => {
      rythme.loopStart = Number(startInput.value);
      renderLoopInfo();
    });
    const endInput = document.createElement('input');
    endInput.type = 'range';
    endInput.min = 1;
    endInput.max = dur;
    endInput.value = rythme.loopEnd || dur;
    endInput.addEventListener('input', () => {
      rythme.loopEnd = Number(endInput.value);
      renderLoopInfo();
    });
    wrap.appendChild(startInput);
    wrap.appendChild(endInput);
    renderLoopInfo();
  }
}

function renderLoopInfo() {
  const el = $('#rythme-loop-info');
  if (!el) return;
  const s = rythme.loopStart;
  const e = rythme.loopEnd || (rythme.userTrack?.buffer?.duration ?? 0);
  el.textContent = `De ${s.toFixed(0)}s à ${e.toFixed(0)}s (${Math.max(1, e - s).toFixed(0)}s)`;
}

function renderRythmeDuration() {
  const wrap = $('#rythme-duration');
  if (!wrap) return;
  wrap.innerHTML = '';
  for (const d of [15, 30, 60]) {
    const b = document.createElement('button');
    b.className = 'pill' + (rythme.duration === d * 1000 ? ' selected' : '');
    b.textContent = `${d}s`;
    b.addEventListener('click', () => {
      rythme.duration = d * 1000;
      renderRythmeDuration();
    });
    wrap.appendChild(b);
  }
}

function renderRythmeMagic() {
  const t = $('#rythme-magic');
  if (!t) return;
  t.setAttribute('aria-checked', String(rythme.magic));
}

/* ---------- Flux (réutilise le flow Challenge) ---------- */

let calPhase = null;
const calHandles = { vfc: null, raf: null }; // handles rVFC/RAF (session-core)
let calStart = 0;
let calSessionToken = 0; // P0.B : ignore callbacks d'une session précédente
let calValidFrames = 0;  // P0.C : fenêtre de frames valides (legacy)
let calReady = false;     // pose stable initiale obligatoire
let calReadySince = null; // P1-03 : fenêtre valide 10 frames → ~400ms
const CAL_REQUIRED_VALID = 10;
const CAL_VALID_MS = 400;
const STILL_MS = 600;
const HANDS_UP_MS = 800;
const LIGHT_SAMPLE_MS = 500;
const FULLBODY_STABLE_MS = 300;
const FULLBODY_MISS_MS = 125;
let launching = false; // anti double-trigger du départ direct
let runRunning = false;   // P1.D : la boucle run tourne
let runFinishing = false;
let runFinishPromise = null;
const rythmeCountdownTok = { value: 0 }; // P0 5.2 : annulation du countdown Rythmé (session-core)
const watchdogRef = { id: null };  // P2-3 : watchdog de fin de run (session-core)
let calCenter = null;     // P2-1 : centre du corps (check « still »)
let stillSince = null; // P1-03 : remplace calStillFrames 15 → 600ms
let calStillFrames = 0;   // P2-1 : frames consécutives stables (legacy)
let lastLightSample = -Infinity; // P1-03 : remplace rythLightSampleCounter 30 → 500ms
// P1-10 : mêmes garanties que Challenge
let rythLightSampleCounter = 0; // legacy
let rythLowLightSince = null;
let rythFullBodyOkStreak = 0; // legacy
let rythFullBodyMissStreak = 0; // legacy
let rythFullBodyOkSince = null; // P1-03 : 7 frames → 300ms
let rythFullBodyMissSince = null; // P1-03 : miss 3 → 125ms

document.addEventListener('ori-visibility-resumed', (event) => {
  const delta = Math.max(0, Number(event.detail?.delta) || 0);
  if (!runRunning) {
    if (calPhase === 'learning') {
      calStart += delta;
      startCalLoop();
    } else if (router.current === 'countdown') {
      rythmeCountdownTok.value++;
      startRythmeCountdown();
    }
    return;
  }
  rythme.startAt += delta;
  startRythmeLoop();
});
document.addEventListener('ori-visibility-abort', () => {
  if (runRunning) finishRythme({ interrupted: true });
  else if (calPhase === 'learning' || router.current === 'countdown') {
    stopCalLoop();
    rythmeCountdownTok.value++;
    setVisibilityActive(false);
    closeCamera();
    router.show('home', { transition: 'back', replace: true });
    showToast('Session interrompue. Aucun score n’a été enregistré.');
  }
});
document.addEventListener('ori-analysis-error', () => {
  if (runRunning) {
    finishRythme({ interrupted: true });
    return;
  }
  if (calPhase) {
    stopCalLoop();
    calPhase = 'failed';
    setCalStatus('Analyse momentanément indisponible. Réessaie.', true);
  }
});

let handSince = null; // P1-03 : remplace calHandsUpFrames 20 → 800ms
let calHandsUpFrames = 0; // legacy

function enterRythmeCalibration(replace = false) {
  // Réinitialisation complète (P0.B)
  stopCalLoop();
  calHandles.vfc = calHandles.raf = null;
  calStart = 0;
  calValidFrames = 0;
  calReady = false;
  calReadySince = null;
  calCenter = null;
  stillSince = null;
  handSince = null;
  calStillFrames = 0;
  rythLightSampleCounter = 0;
  lastLightSample = -Infinity;
  rythLowLightSince = null;
  rythFullBodyOkStreak = 0;
  rythFullBodyMissStreak = 0;
  rythFullBodyOkSince = null;
  rythFullBodyMissSince = null;
  calSessionToken++;
  const token = calSessionToken;

  router.show('calibration', { transition: 'forward', replace });
  setVisibilityActive(true);
  calPhase = 'learning';
  counter.reset();
  counter.speed = 'standard';
  setCalStatus('Préparation…');
  updateCalSkip();
  const progress = $('#cal-progress');
  if (progress) progress.textContent = '0/5';

  startCamera().then((errMsg) => {
    if (token !== calSessionToken) return;        // session périmée
    if (calPhase === 'failed' || errMsg) return;   // erreur déjà affichée
    setCalStatus('Fais 3 fa’arapu naturels. On s’occupe du reste.');
    updateCalSkip();
    calStart = performance.now(); // P0-1 : même horloge que le tick caméra (rVFC)
    startCalLoop();
  });
}

/** Ouvre caméra + modèle. Retourne null si OK, sinon le message d'erreur. */
async function startCamera() {
  try {
    await openCamera();
    attachVideo();
    await loadModel((msg) => setCalStatus(msg));
    return null;
  } catch (e) {
    const err = cameraError(e);
    setVisibilityActive(false);
    closeCamera();
    setCalStatus(`${err.title} — ${err.text}`, true);
    calPhase = 'failed';
    return `${err.title} — ${err.text}`;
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

/** Dessine le squelette néon sur l'overlay canvas (calibration uniquement)
 *  NE PAS appeler pendant le run : paintRec() gère déjà le squelette sur recording.canvas */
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

  // Silhouette fantôme néon (Mode Ghost)
  if (runRunning) {
    const elapsedSec = (Date.now() - rythme.startAt) / 1000;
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
  $('#cal-retry')?.classList.toggle('hidden', !isErr);
}

function updateCalSkip() {
  const button = $('#cal-skip');
  if (!button) return;
  const cal = getCalibrationForCamera(getCameraState());
  const valid = Boolean(cal && !needsRecalibration(cal, getCameraState()));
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
    calValidFrames = 0;
    calReady = false;
    calReadySince = null;
    stillSince = null;
    calStillFrames = 0;
    calCenter = null;
    handSince = null;
    setCalStatus('Recule un peu pour voir tout ton corps.');
    return;
  }
  const sig = buildSignal(lm, res.worldLandmarks, currentVisibleView());
  if (!sig) {
    if (calPhase !== 'learning') return;
    calValidFrames = 0;
    calReady = false;
    calReadySince = null;
    return;
  }
  const { signalA, signalB, visMin, visAvg, inFrame, deg, bodyPx, fullBodyFramed } = sig;

  // P1-10 : mêmes préconditions que Challenge (lumière + taille + cadrage complet)
  const base = baseCalibrationChecks(sig) || { pose: visMin > 0.5, angle: deg <= 35, frame: inFrame, size: (sig.bodyPx || 0) >= CAL_MIN_BODY_PX };
  // P1-03 : échantillonnage lumière FPS-indépendant (30 frames → 500ms)
  if (t - lastLightSample >= LIGHT_SAMPLE_MS) {
    lastLightSample = t;
    const lightInfo = estimateLightLevel(currentVisibleView());
    if (lightInfo) {
      const lightOk = isLightOk(lightInfo);
      base.light = lightOk;
      if (!lightOk) { if (rythLowLightSince === null) rythLowLightSince = t; }
      else rythLowLightSince = null;
    } else base.light = true;
  } else {
    base.light = rythLowLightSince === null;
  }
  // P1-03 : cadrage complet FPS-indépendant (7 frames → 300ms, miss 3 → 125ms)
  if (fullBodyFramed) {
    if (rythFullBodyOkSince === null) rythFullBodyOkSince = t;
    rythFullBodyMissSince = null;
    rythFullBodyOkStreak = 7;
    rythFullBodyMissStreak = 0;
  } else {
    if (rythFullBodyMissSince === null) rythFullBodyMissSince = t;
    if (t - rythFullBodyMissSince >= FULLBODY_MISS_MS) {
      rythFullBodyOkSince = null;
      rythFullBodyOkStreak = 0;
    }
    rythFullBodyMissStreak = 1;
  }
  const bodyFramedStable = rythFullBodyOkSince !== null && t - rythFullBodyOkSince >= FULLBODY_STABLE_MS;

  const sc = lm[11] && lm[12] && lm[23] && lm[24]
    ? {
        x: (lm[11].x + lm[12].x + lm[23].x + lm[24].x) / 4,
        y: (lm[11].y + lm[12].y + lm[23].y + lm[24].y) / 4
      }
    : null;
  if (sc) {
    if (calCenter) {
      const jump = Math.hypot(sc.x - calCenter.x, sc.y - calCenter.y);
      if (jump < 0.04) {
        if (stillSince === null) stillSince = t;
        calStillFrames = 15;
      } else {
        stillSince = null;
        calStillFrames = 0;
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
    still: stillSince !== null && t - stillSince >= STILL_MS,
    size: base.size
  };
  for (const [k, v] of Object.entries(toggles)) {
    const el = document.querySelector(`[data-check="${k}"]`);
    if (el) el.classList.toggle('ok', v);
  }

  // Précondition stricte : visibilité, cadrage, angle puis stabilité initiale.
  if (!(toggles.pose && toggles.frame && toggles.angle)) {
    calValidFrames = 0;
    calReady = false;
    calReadySince = null;
    stillSince = null;
    handSince = null;
    calStillFrames = 0;
    calCenter = null;
    calHandsUpFrames = 0;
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
  // P1-03 Hands-Free Launch FPS-indépendant : remplace handsUpFrames 20 → 800ms
  const handsUp = lm[15] && lm[16] && lm[0] &&
    lm[15].y < lm[0].y && lm[16].y < lm[0].y &&
    (lm[15].visibility ?? 1) > 0.4 && (lm[16].visibility ?? 1) > 0.4;
  if (handsUp) {
    if (handSince === null) handSince = t;
    if (t - handSince >= HANDS_UP_MS) {
      handSince = null;
      setCalStatus('🙌 Mains levées ! Lancement immédiat…');
      stopCalLoop();
      startRythmeCountdown();
      return;
    }
  } else {
    handSince = null;
    calHandsUpFrames = 0;
  }

  if (!calReady) {
    if (stillSince === null || t - stillSince < STILL_MS) {
      setCalStatus('Reste immobile ou lève les 2 mains 🙌 pour lancer.');
      calReadySince = null;
      calValidFrames = 0;
      return;
    }
    calReady = true;
    calReadySince = t;
    setCalStatus('Fais 3 fa’arapu amples ou lève les 2 mains 🙌 pour lancer.');
  }
  if (calReadySince === null) calReadySince = t;
  if (t - calReadySince < CAL_VALID_MS) return;

  if (res.cached || calPhase !== 'learning') return;
  counter.push(t, signalA, signalB, visAvg, true);

  if (calPhase === 'learning') {
    const n = counter.cycles.length;
    const el = $('#cal-progress');
    if (el) el.textContent = `${Math.min(n, 5)}/5`;
    const shouldFinalize = n >= 5 || (n >= 3 && calTimeoutElapsed(t, calStart, 9000));
    if (shouldFinalize) {
      calPhase = 'done';
      const summary = summarizeCalibrationCycles(counter.cycles);
      if (!summary.ok) {
        calPhase = 'failed';
        setCalStatus('Mouvements trop irréguliers. Recommence plus lentement et plus amplement.', true);
        const failTok = calSessionToken;
        setTimeout(() => { if (failTok === calSessionToken) enterRythmeCalibration(true); }, 1200);
        return;
      }
      counter.setCalibration(summary.amplitude);
      // P2-2 : calibration schemaVersion 2 (cameraKey + quality) comme Challenge
      saveCalibration(calibrationFromCounter(counter, getCameraState(), summary));
      setCalStatus('Calibration réussie ! Lancement…');
      const okToken = calSessionToken;
      setTimeout(() => {
        if (okToken !== calSessionToken) return; // session périmée
        stopCalLoop();
        startRythmeCountdown();
      }, 600);
    } else if (calTimeoutElapsed(t, calStart) && n < 3) {
      calPhase = 'failed';
      setCalStatus('Aucun mouvement détecté. Répète les fa’arapu plus amples.', true);
      const reToken = calSessionToken;
      setTimeout(() => {
        if (reToken !== calSessionToken) return;
        calPhase = 'learning';
        counter.reset();
        calStart = performance.now(); // P0-1 : même horloge que le tick
        calValidFrames = 0;
        calReady = false;
        calReadySince = null;
        stillSince = null;
        handSince = null;
        calStillFrames = 0;
        calCenter = null;
        rythLightSampleCounter = 0;
        lastLightSample = -Infinity;
        rythLowLightSince = null;
        rythFullBodyOkStreak = 0;
        rythFullBodyMissStreak = 0;
        rythFullBodyOkSince = null;
        rythFullBodyMissSince = null;
      }, 1500);
    }
  }
}

function startRythmeCountdown() {
  stopCalLoop();
  router.show('countdown', { transition: 'forward', replace: true });
  coreStartCountdown({ mode: 'rythme', onGo: startRythmeRun, tokenRef: rythmeCountdownTok });
}

/* ---------- Run Rythmé (le danseur est DJ) ---------- */

function startRythmeRun() {
  router.show('run', { transition: 'forward', replace: true });
  attachVideoToStage();
  const label = $('#run-label');
  if (label) label.textContent = "FA'ARAPU";
  counter.reset();
  counter.speed = 'standard';
  rythme.startAt = Date.now();
  rythme.fpsWindow = [];
  rythme.lastRate = 1;
  rythme.lastCadence = 0;

  const cal = getCalibrationForCamera(getCameraState());
  if (cal?.calAmp) counter.setCalibration(cal.calAmp);

  // Lancer la musique
  ensureCtx();
  const start = rythme.useLoop ? rythme.loopStart : 0;
  const end = rythme.useLoop ? rythme.loopEnd : 0;
  const trackId = rythme.trackId === 'user' ? 'user' : rythme.trackId;
  // §5.8/§8 : vérifier le retour de playTrack — un échec audio donne une session
  // silencieuse explicitement signalée, jamais un échec silencieux.
  const audioOk = playTrack(trackId, { start, end, rate: 1 });
  if (!audioOk) {
    showToast('Audio indisponible — session silencieuse');
  }
  markMovement(); // fenêtre de grâce 2s avant le 1er fade de silence
  earcon('go');

  // Mode Magique : activable en Rythmé (défaut ON, bouton live visible)
  setupMagicLive();
  magic.setEnabled(rythme.magic);
  magic.setFunBoost(false);
  updateMagicSurface();

  // Éléments BPM — §8 : piste utilisateur → « BPM estimé » assumé, jamais un faux 100 silencieux.
  rythme.rateEl = $('#run-bpm');
  if (rythme.rateEl) {
    const isUser = rythme.trackId === 'user';
    const baseBpm = isUser ? (rythme.userTrack?.bpm || 100) : (TRACKS[trackId]?.bpm || 100);
    rythme.rateEl.textContent = `${baseBpm} BPM${isUser ? ' estimé' : ''}`;
    rythme.rateEl.classList.remove('hidden');
  }
  const wave = $('#run-wave');
  if (wave) wave.classList.remove('hidden');

  // P0 audit §18-7 : démarrer l'enregistrement — il manquait en Rythmé (aucun
  // replay/vidéo sauvegardée) ; la piste audio est ajoutée si la musique a démarré.
  const recordingState = startRec(audioOk ? createAudioCapture() : null);
  rythme.audioIncluded = Boolean(recordingState?.audioIncluded);
  if (audioOk && !rythme.audioIncluded) {
    showToast('Le replay sera sans audio : capture audio indisponible sur ce navigateur.');
  }

  runRunning = true;      // P1.D : cycle de vie boucle run
  setPwaSessionActive(true);
  runFinishing = false;
  resetLiveCombo();
  ghost.init('rythme', metricKeyOf({ mode: 'rythme', duration: rythme.duration }), rythme.duration);
  setVisibilityActive(true);
  startRythmeLoop();
  // P2-3 : watchdog de fin de run (le timer ne doit pas dépendre des frames)
  startWatchdog({
    startAt: () => rythme.startAt,
    duration: () => rythme.duration,
    isRunning: () => runRunning,
    onFinish: () => finishRythme(),
    ref: watchdogRef
  });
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
  if (counter.last && t - counter.last > 2000) return 0;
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
  let hit = false;
  let p2p = 0;
  if (lm) {
    const sig = buildSignal(lm, res.worldLandmarks, currentVisibleView());
    // P1-06 : garde visibilité minimale en run sans bloquer timer/audio/paintRec
    if (sig && sig.visMin >= 0.35 && !res.cached) {
      const out = counter.push(t, sig.signalA, sig.signalB, sig.visAvg, false);
      hit = out.hit;
      p2p = out.p2p;
    }

    // P0-5 : surface magique réessayée tant que la vidéo n'a pas de dimensions
    if (video.videoWidth > 0 && !magic.hasTransform) updateMagicSurface();

    // Déclencheurs gestuels magiques (hanches, mains, clap, poussière bras+jambes)
    if (magic.enabled && sig && sig.visMin >= 0.35) {
      magic.processLandmarks(lm);
    }
  }

  // Squelette néon et Ghost sur l'overlay live
  drawOverlay();

  // Score
  const count = counter.count;
  $('#run-score').textContent = String(count);
  const curElapsed = Math.max(1, (Date.now() - rythme.startAt) / 1000);
  updateLiveCombo({ count, cadence: count / curElapsed });

  // Mode Magique : spawn sur roulement (intensité cadence)
  if (magic.enabled && lm && hit) {
    const intensity = Math.min(5, Math.max(1, Math.round(p2p / (counter.calAmp || 0.05))));
    magic.trigger(lm[23], intensity);
  }

  // Timer
  const remain = Math.max(0, rythme.duration - (Date.now() - rythme.startAt));
  const timer = $('#run-timer');
  timer.textContent = (remain / 1000).toFixed(1) + 's';
  timer.classList.toggle('warning', remain < 5000 && remain >= 3000);
  timer.classList.toggle('danger', remain < 3000);

  // Mapping cadence → BPM live (le danseur est DJ) + fade de silence (§9 audit)
  const cad = liveCadence(t);
  if (cad > 0) {
    resumeAudioFromMovement();
    markMovement(t);
    const rate = cadenceToRate(cad);
    setRate(rate, { smooth: 0.2 });
    rythme.lastRate = rate;
    rythme.lastCadence = cad;
    if (rythme.rateEl) {
      const isUser = rythme.trackId === 'user';
      const baseBpm = isUser ? (rythme.userTrack?.bpm || 100) : (TRACKS[rythme.trackId]?.bpm || 100);
      rythme.rateEl.textContent = `${rateToBpm(baseBpm, rate)} BPM${isUser ? ' (estimé)' : ''} · ${rate.toFixed(2)}×`;
    }
  }
  // 2s sans cadence → fade vers zéro en 1,5s ; reprise progressive au mouvement.
  updateSilenceFade(t);

  paintRec({ landmarks: lm, count, startAt: rythme.startAt, duration: rythme.duration, fps, label: "FA'ARAPU · Rythmé" });

  if (remain <= 0) finishRythme();
}

/* ---------- Fin / Résultat ---------- */

function setupMagicLive() {
  coreSetupMagicLive(rythme.magic);
}

function finishRythme({ interrupted = false } = {}) {
  // P1.D : finalisation unique et idempotente (timer, Stop, Back, erreur).
  if (runFinishing) return runFinishPromise;
  runFinishing = true;
  runRunning = false;
  resetLiveCombo();
  setVisibilityActive(false);
  setPwaSessionActive(false);
  stopRythmeLoop();
  runFinishPromise = (async () => {
    const m = counter.metrics(performance.now()); // P0-2 : même horloge que push() (rVFC)
    const blob = await stopRec();
    if (interrupted) {
      stopPlayback();
      magic.setEnabled(false);
      closeCamera();
      showToast('Session interrompue. Aucun score n’a été enregistré.');
      router.show('home', { transition: 'back' });
      return;
    }
    fadeOut(1.5);
    earcon('fin');
  // ID commun vidéo + session (replay vidéo dans l'Historique)
  const sessionId = String(Date.now());

  // Persistance vidéo IndexedDB (5 dernières, auto-suppression — VI-04)
  if (blob) {
    try {
      await saveVideo(sessionId, blob, { mode: 'rythme' });
      await trimVideos(5);
    } catch { showToast('Replay non sauvegardé, score conservé. Le stockage vidéo est indisponible.'); }
  }

  // Record lu UNE fois : réutilisé pour l'intensité de l'explosion finale ET
  // pour l'affichage Résultat (pas de double lecture localStorage).
  // §9.1 : clé du run en cours (durée) — jamais une comparaison 15 s vs 60 s.
  const rec = getRecord('rythme', metricKeyOf({ mode: 'rythme', duration: rythme.duration }));

  // Mode Magique : explosion finale + désactivation. Densité proportionnelle
  // à la performance vs record (cohérence globale de l'effort) : premier run
  // ou record battu → explosion max (intensity 1), sinon ratio score/record.
  if (magic.enabled) {
    const _lastLm = getSharedLm();
    if (_lastLm) {
      const finalIntensity = rec > 0 ? Math.min(1, m.count / rec) : 1;
      magic.explosionAtNormalized(_lastLm[23], 20, finalIntensity);
      setTimeout(() => magic.setEnabled(false), 800);
    } else {
      magic.setEnabled(false);
    }
  }
  $('#magic-live')?.classList.add('hidden');

  const isRecord = m.count > 0 && m.count > rec;

  const result = {
    id: sessionId,
    mode: 'rythme',
    score: m.count,
    metric: 'count',
    count: m.count,
    peak: m.peak,
    avg: m.avg,
    cadence: m.avg,
    reg: m.reg,
    recordBreak: isRecord,
    duration: rythme.duration,
    date: new Date().toISOString(),
    track: rythme.trackId,
    metricKey: metricKeyOf({ mode: 'rythme', duration: rythme.duration }),
    audioIncluded: rythme.audioIncluded,
    blob
  };
  rythme.result = result;

  $('#result-score').textContent = '0';
  animateScore(m.count);
  renderArcadeRank(result);
  renderCoach({ ...result, recordBreak: isRecord, reg: m.reg });
  $('#result-label').textContent = 'fa’arapu';
  $('#result-record').classList.toggle('hidden', !isRecord);
  $('#result-cadence').textContent = `${m.avg.toFixed(1)} tours/s`;
  $('#result-regularite').textContent = `Régularité : ${Math.round(m.reg * 100)}%`;
  $('#result-mode').textContent = `Rythmé · ${TRACKS[rythme.trackId]?.label ?? 'Musique'}`;
  $('#result-tempo').textContent = `${Math.round(rythme.duration / 1000)}s`;
  $('#result-audio').textContent = rythme.audioIncluded ? 'Inclus' : 'Vidéo seule';

  const wrap = $('#result-replay');
  if (blob) {
    const v = $('#replay-video');
    // P0 5.4 : révoquer l'ancienne Object URL avant d'en créer une nouvelle
    if (rythme.lastReplayUrl) URL.revokeObjectURL(rythme.lastReplayUrl);
    rythme.lastReplayUrl = URL.createObjectURL(blob);
    v.src = rythme.lastReplayUrl;
    v.loop = getSettings().loopVideo !== false;
    wrap.classList.remove('hidden');
    $('#result-replay-empty')?.classList.add('hidden');
  } else {
    wrap.classList.add('hidden');
    $('#result-replay-empty')?.classList.remove('hidden');
  }

  // P0 5.4 : fermer la caméra AVANT d'afficher Résultat.
  closeCamera();
  // §5.4 : arrêter la source APRÈS le fade (1,5s) — stopPlayback immédiat
  // coupait la rampe de fade dès l'affichage de Résultat (coupure sèche).
  // stopPlayback est idempotent : un Back/résultat pendant les 1,6s est sans risque.
  setTimeout(() => stopPlayback(), 1600);

  saveSession({
    id: sessionId,
    mode: 'rythme',
    score: m.count,
    count: m.count,
    peak: m.peak,
    pointsFun: 0,
    cadence: m.avg,
    regularity: m.reg,
    duration: rythme.duration,
    date: result.date,
    recordBreak: isRecord,
    metric: 'count',
    audioIncluded: result.audioIncluded
  });

  router.show('result', { transition: 'forward', replace: true });
  })();
  return runFinishPromise;
}

/* ---------- Actions ---------- */

async function onRythmeLancer(event) {
  const launchButton = event?.currentTarget;
  if (launching) return;
  if (launchButton) { launchButton.disabled = true; launchButton.setAttribute('aria-busy', 'true'); }
  // P0-3 : calibration absente OU invalide pour la caméra courante → calibrer
  const cal = getCalibrationForCamera(getCameraState());
  if (needsRecalibration(cal, getCameraState())) {
    if (cal) showToast('Caméra changée — recalibration nécessaire.');
    enterRythmeCalibration();
    return;
  }
  // Départ direct : on ouvre quand même caméra + modèle avant le countdown
  launching = true;
  const errMsg = await startCamera();
  launching = false;
  if (errMsg && launchButton) { launchButton.disabled = false; launchButton.removeAttribute('aria-busy'); }
  if (errMsg) {
    showToast(errMsg);
    return;
  }
  startRythmeCountdown();
}

async function onFlipCamera() {
  try {
    await withBusy([$('#cal-flip'), $('#run-flip')], () => nextCamera());
  } catch (e) {
    const err = cameraError(e);
    if (router.current === 'calibration') {
      calPhase = 'failed';
      stopCalLoop();
    }
    setCalStatus(`${err.title} — ${err.text}`, true);
    return;
  }
  if (router.current === 'run') {
    setVisibilityActive(false);
    stopRythmeLoop();
    void stopRec().catch(() => {});
    stopPlayback();
    closeCamera();
    showToast('Caméra changée — recalibration nécessaire.');
    enterRythmeCalibration(true);
  } else if (router.current === 'calibration') {
    closeCamera();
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

function initRythme() {
  // Garde de mode : ne s'exécute que si le mode actif est Rythmé
  const guarded = (fn) => (...a) => {
    if (state.get().selectedMode !== 'rythme') return;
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
    const cal = getCalibrationForCamera(getCameraState());
    if (cal && !needsRecalibration(cal, getCameraState())) {
      stopCalLoop();
      startRythmeCountdown();
    } else {
      setCalStatus('Calibration requise au premier lancement.', true);
    }
  }));
  $('#cal-flip')?.addEventListener('click', guarded(onFlipCamera));
  $('#cal-back')?.addEventListener('click', guarded(() => {
    stopCalLoop();
    closeCamera();
    router.back();
  }));
  // Nettoyage quand on quitte le flux par back (bouton matériel / geste)
  router.onBack('calibration', () => {
    if (state.get().selectedMode !== 'rythme') return;
    stopCalLoop();
    setVisibilityActive(false);
    closeCamera();
  });
  router.onBack('countdown', () => {
    if (state.get().selectedMode !== 'rythme') return;
    setVisibilityActive(false);
    closeCamera();
  });
  router.onBack('run', () => {
    if (state.get().selectedMode !== 'rythme') return;
    stopRythmeLoop();
    setVisibilityActive(false);
    void stopRec().catch(() => {}); // enregistrement en cours → abandonné
    closeCamera();
    stopPlayback();
  });
  router.onBack('result', () => {
    if (state.get().selectedMode !== 'rythme') return;
    closeCamera();
    stopPlayback();
    releaseRythmeReplay(); // P0 §10 : révoquer l'Object URL du replay à la fermeture
  });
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
    stopPlayback();
    enterRythmeCalibration(true);
  }));
  $('#result-home')?.addEventListener('click', guarded(() => {
    releaseRythmeReplay(); // critère 12 : zéro URL orpheline (show() direct ≠ onBack)
    closeCamera();
    stopPlayback();
    router.show('home', { transition: 'back' });
  }));

  $('#share-card')?.addEventListener('click', guarded(async () => {
    if (!rythme.result) return;
    try {
      const res = await shareCard(rythme.result);
      if (res?.ok) updateSession(rythme.result.id, { shared: true });
      else showToast('Partage annulé ou indisponible.');
    } catch { showToast('Impossible de préparer la carte de partage.'); }
  }));
  $('#share-vs')?.addEventListener('click', guarded(async () => {
    if (!rythme.result) return;
    try {
      const res = await shareVsChallenge(rythme.result);
      if (res.method === 'clipboard') {
        showToast('Lien de défi copié ! Envoie-le à tes amis ⚔️');
      } else if (res.ok) {
        showToast('Défi partagé avec succès ! 🔥');
      }
    } catch { showToast('Impossible de générer le lien de défi.'); }
  }));
  $('#share-video')?.addEventListener('click', guarded(async () => {
    if (!rythme.result) return;
    try {
      const res = await shareVideo(rythme.result.blob);
      if (res?.ok) updateSession(rythme.result.id, { shared: true });
      else showToast('Aucun replay vidéo disponible à partager.');
    } catch { showToast('Impossible de partager ce replay vidéo.'); }
  }));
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

export { initRythme, renderRythmeConfig, stopPlayback };
