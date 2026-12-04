/* ============================================================
   ORI-CHALLENGE — FUN (Feature 4 : Mode Fun)
   Source : PLAN-REFONTE §6.10, §13.6
   Pas de comptage de fa'arapu : points Fun récompensant
   complexité × vitesse × variété (+ riff, défis, boosts).
   Boosts persistants : ×1.25 (500), ×1.5 (2000), ×2 (6000).
   ============================================================ */

import { router } from './router.js';
import { FUN_METRIC_VERSION } from './measurement-version.js';
import { renderChoicePills } from './ui-controls.js';
import { getActiveChallenge, renderChallengeConfig, renderChallengeOutcome, formatSessionDuration } from './vs-challenge.js';
import { state } from './state.js';
import {
  getCalibrationForCamera, saveCalibration, saveSession, updateSession, getRecord, getSettings,
  getHistory, get, set, saveVideo, trimVideos, metricKeyOf, KEYS
} from './storage.js';
import { setSharedLm, getSharedLm, clearSharedLm } from './pose-share.js';
import {
  animateScore, renderArcadeRank, renderCoach, resetLiveCombo, triggerHaptic
} from './result-effects.js';
import {
  video, overlay, closeCamera, cameraError, currentVisibleView, estimateLightLevel,
  startRec, paintRec, stopRec, releaseRecordingBlob,
  setLastLandmarks, drawSkeleton, getCameraState
} from './video.js';
import { open as openCamera, flip as nextCamera, withBusy } from './camera-controller.js';
import { loadModel, detect, buildSignal, counter, OneEuro } from './modes.js';
import { magic } from './magic.js';
import { earcon } from './audio.js';
import { shareCard, shareVideo, shareVsChallenge } from './share.js';
import { showToast } from './toast.js';
import { calibrationFromCounter, needsRecalibration, calTimeoutElapsed, summarizeCalibrationCycles, baseCalibrationChecks, CAL_MIN_BODY_PX, isLightOk } from './calibration.js';
import { detectMoveTypes, MOVE_TYPES } from './move-types.js';
import { sampleTimestamp, hasTrackingGap } from './motion-sample.js';
import { setVisibilityActive } from './visibility-pause.js';
import {
  attachVideo as coreAttachVideo,
  attachVideoToStage as coreAttachVideoToStage,
  updateMagicSurface as coreUpdateMagicSurface,
  attachMagicCanvas,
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
  finalizeSession, shareFeedback, epochFromPerf, sessionTiming, centuryBonus,
  createPartialBodyTracker, renderPartialBody
} from './session-logic.js';

const MODE = 'fun';

/* ---------- Défis surprises (CDC §5.3) — machine d'état P0 §7 ----------
   Chaque défi a une condition MESURABLE (compteur) indépendante du FPS.
   États : pending → active → succeeded | failed | expired.
   On n'attribue JAMAIS +50 simplement parce qu'un défi est encore affiché. */
const CHALLENGES = [
  { id: 'double', label: 'Double ta cadence !', mult: 2, type: 'difficile', need: 3, target: 'cadence' },
  { id: 'plus5', label: '5 départs rapides !', mult: 1.5, type: 'simple', need: 5, target: 'move' },
  { id: 'bras', label: 'Bras en l’air !', mult: 1.5, type: 'simple', need: 4, target: 'bras' },
  { id: 'jambes', label: 'Fais bouger tes jambes !', mult: 1.5, type: 'simple', need: 4, target: 'jambes' },
  { id: 'explosif', label: 'Tout en puissance !', mult: 2, type: 'difficile', need: 3, target: 'cadence' },
  { id: 'combine', label: 'Varie les mouvements !', mult: 1.5, type: 'simple', need: 3, target: 'variety' }
];

const BOOSTS = [
  { mult: 1.25, at: 500 },
  { mult: 1.5, at: 2000 },
  { mult: 2, at: 6000 }
];

const CHALLENGE_BONUS = 50;          // points d'un défi réussi
const CHALLENGE_DURATION_MS = 8000;  // durée d'un défi
const FIRST_CHALLENGE_AFTER_MS = 2000; // ≥1 défi par session, après 2 s
const CHALLENGE_SPAWN_P = 0.03;      // probabilité des défis suivants par événement
const MOVE_SLOT_MS = 150;            // créneau du gate d'événements (FPS-indépendant)

/* Machine d'état d'un défi actif */
function challengeProgress(ch, types) {
  // Incrémente un compteur selon la condition mesurable du défi
  switch (ch.target) {
    case 'move': return 1;                              // chaque départ de mouvement
    case 'bras': return types.has('bras') ? 1 : 0;      // mouvements de bras
    case 'jambes': return types.has('jambes') ? 1 : 0;  // mouvements de jambes (P1-2)
    case 'cadence': return types.size >= 2 ? 1 : 0;     // intensité (multi-mouvements)
    case 'variety': return fun.varietyTypes.size >= 2 ? 1 : 0;
    default: return 1;
  }
}

/* ---------- État Fun ---------- */

const fun = {
  duration: 30000,
  points: 0,
  displayPoints: 0,
  runBoostMultiplier: 1,
  totalCumul: 0,        // points Fun cumulés (toutes sessions)
  startAt: 0,           // MOD-18 : horloge monotone (performance.now)
  raf: null,
  vfc: null,
  fpsWindow: [],
  activeTypes: new Set(),
  typeEvents: [],        // { t, type } pour cadence
  varietyTypes: new Set(), // types vus dans la fenêtre 30s
  varietySince: 0,
  riffWindow: [],        // types récents pour riff
  activeChallenge: null,
  challengeUntil: 0,
  challengeDone: false,
  challengeCount: 0,
  challengesWon: 0,      // MOD-08 : nombre cumulé de défis réussis dans la session
  lastMovementT: 0,
  lastMoveSlot: -1,  // P1.C bis : créneau 150 ms du gate d'événements (FPS-indépendant)
  prevT: null,        // P1.C : timestamp précédent (ms) pour vélocités/s (sentinelle null)
  typeActiveUntil: {}, // P1-1 : fenêtre 500 ms des types encore actifs
  result: null,
  prevLm: null,
  lastReplayUrl: null // P0 5.4 : Object URL replay (révoquée au remplacement)
};

const $ = (s) => document.querySelector(s);
const isActiveMode = () => state.get().selectedMode === MODE;
const KEYS_FUN_TOTAL = KEYS.funTotal || 'fun_total_points';

/* ---------- Config Fun ---------- */

function resetLaunchButton() {
  const launchButton = $('#fun-cta');
  if (launchButton) { launchButton.disabled = false; launchButton.removeAttribute('aria-busy'); }
}

function renderFunConfig() {
  resetLaunchButton();
  const total = get(KEYS_FUN_TOTAL, 0);
  fun.totalCumul = total;
  const boost = currentBoost(total);
  const record = getRecord(MODE, metricKeyOf({ mode: MODE, duration: fun.duration, metricVersion: FUN_METRIC_VERSION }));
  const recordText = record > 0 ? `Record : ${Math.round(record)} points Fun · mesure v${FUN_METRIC_VERSION}. ` : `Pas encore de record · mesure v${FUN_METRIC_VERSION}. `;
  $('#fun-record').textContent = boost
    ? `${recordText}Boost personnel : ×${boost.mult} (${total} pts cumulés)`
    : `${recordText}${total} pts cumulés — débloque ×1.25 à 500`;
  renderFunDuration();
  renderChallengeConfig(MODE, renderFunConfig);
}

function setFunConfig({ duration } = {}) {
  if ([15000, 30000, 60000].includes(duration)) fun.duration = duration;
}

function renderFunDuration() {
  renderChoicePills($('#fun-duration'),
    [15, 30, 60].map((d) => ({ value: d, label: `${d}s` })),
    (d) => fun.duration === d * 1000,
    (d) => { fun.duration = d * 1000; renderFunConfig(); });
}

function currentBoost(total) {
  let boost = null;
  for (const b of BOOSTS) {
    if (total >= b.at) boost = b;
  }
  return boost;
}

/* ---------- Flux (calibration + countdown partagés) ---------- */

// null | 'learning' | 'retrying' | 'done' | 'failed'
let calPhase = null;
const calHandles = { vfc: null, raf: null }; // handles rVFC/RAF (session-core)
let calStart = 0;
let calSessionToken = 0; // P0.B / MOD-04 : ignore les callbacks de session précédente
let calReady = false;     // pose stable initiale obligatoire
let calReadySince = null;
let calCenter = null;    // centre du corps (check « still »)
let stillSince = null;
let lastLightSample = -Infinity;
let funLowLightSince = null;
let funFullBodyOkSince = null;
let funFullBodyMissSince = null;
let retryPinned = false; // MOD-01 : « Réessayer » reste visible après un échec
let launching = false; // anti double-trigger du départ direct
let funRunning = false;   // P1.D : la boucle run tourne
let funFinishing = false; // P1.D : la finalisation est en cours / a eu lieu
let funFinishPromise = null;
const funCountdownTok = { value: 0 }; // P0 5.2 : annulation du countdown Fun (session-core)
const funWatchdogRef = { id: null };  // P2-3 : watchdog de fin de run (session-core)
const partialBody = createPartialBodyTracker(RUN.PARTIAL_BODY_MS); // MOD-11

const isCalibrating = () => router.current === 'calibration'
  && (calPhase === 'learning' || calPhase === 'retrying');

function resetCalibrationTracking() {
  calReady = false;
  calReadySince = null;
  calCenter = null;
  stillSince = null;
  lastLightSample = -Infinity;
  funLowLightSince = null;
  funFullBodyOkSince = null;
  funFullBodyMissSince = null;
  fun.prevLm = null;
}

/**
 * MOD-02 / AUD-02 : abandon unique du mode Fun (Back calibration/countdown/run,
 * changement de caméra en run, abandon de visibilité). MOD-04 : jeton incrémenté.
 */
function abandonFun({ closeCam = true } = {}) {
  calSessionToken++;
  funCountdownTok.value++;
  stopCalLoop();
  if (funRunning) void stopRec().catch(() => {});
  funRunning = false;
  stopFunLoop();
  calPhase = null;
  retryPinned = false;
  launching = false;
  setVisibilityActive(false);
  setPwaSessionActive(false);
  resetLiveCombo();
  partialBody.reset();
  renderPartialBody(false);
  magic.setEnabled(false);
  magic.resetSmooth();
  clearSharedLm();
  if (closeCam) closeCamera();
}

document.addEventListener('ori-visibility-resumed', (event) => {
  if (!isActiveMode()) return;
  const delta = Math.max(0, Number(event.detail?.delta) || 0);
  if (funRunning) {
    shiftRunClock(delta);
    coreStopRunLoop(fun);
    startFunLoop();
  } else if (isCalibrating()) {
    calStart += delta;
    counter.shiftClock?.(delta); // MOD-09 (I1)
    counter.resetTracking(); // trajet non observé pendant la pause
    resetCalibrationTracking(); // recadrage et immobilité à vérifier sur de nouvelles frames
    if (calPhase === 'learning') {
      stopCalLoop();
      startCalLoop();
    }
  } else if (router.current === 'countdown') {
    funCountdownTok.value++;
    startFunCountdown();
  }
});
document.addEventListener('ori-visibility-abort', () => {
  if (!isActiveMode()) return;
  if (funRunning) {
    finishFun({ interrupted: true });
  } else if (router.current === 'calibration' || router.current === 'countdown') {
    abandonFun();
    router.show('home', { transition: 'back', replace: true });
    showToast('Session interrompue. Aucun score n’a été enregistré.');
  }
});
document.addEventListener('ori-analysis-error', () => {
  if (!isActiveMode()) return;
  if (funRunning) {
    finishFun({ interrupted: true });
    return;
  }
  if (isCalibrating()) {
    stopCalLoop();
    calPhase = 'failed';
    setCalStatus('Analyse momentanément indisponible. Réessaie.', true);
  }
});
// MOD-03 : le CTA redevient actif à chaque retour sur l'écran de config Fun.
document.addEventListener('ori-route-changed', (event) => {
  if (event.detail?.screen === 'fun-config' && isActiveMode() && !launching) resetLaunchButton();
});

/** Décale les références temporelles du run après une pause (visibilité / confirmation). */
function shiftRunClock(delta) {
  fun.startAt += delta;
  fun.varietySince += delta;
  fun.challengeUntil += delta;
  for (const event of [...fun.typeEvents, ...fun.riffWindow]) event.t += delta;
  resetFunTracking(); // pas de vélocité calculée sur l'intervalle de pause
  counter.shiftClock?.(delta); // MOD-09 (I1)
  counter.resetTracking(); // trajet non observé pendant la pause
}

function enterFunCalibration(replace = false) {
  // --- Réinitialisation complète de l'état de calibration (P0.B) ---
  stopCalLoop();                 // coupe l'ancienne boucle + ses callbacks
  counter.reset();               // zéro cycle, filtres remis à neuf
  counter.speed = 'standard';    // profil neutre pour la calibration
  calStart = 0;
  resetCalibrationTracking();
  retryPinned = false;
  const token = ++calSessionToken; // toute callback async/detection d'avant est ignorée

  router.show('calibration', { transition: 'forward', replace });
  setVisibilityActive(true);
  calPhase = 'learning';
  setCalStatus('Préparation…');
  updateCalSkip();
  $('#light-warning')?.classList.add('hidden');
  const progress = $('#cal-progress');
  if (progress) progress.textContent = `0/${CAL.TARGET_CYCLES}`;
  ['pose', 'angle', 'frame', 'light', 'still', 'size'].forEach((k) => {
    const el = document.querySelector(`[data-check="${k}"]`);
    if (el) el.classList.remove('ok');
  });

  startCamera(token).then((res) => {
    if (token !== calSessionToken || router.current !== 'calibration') return; // session périmée
    if (res.error) return;
    if (res.cancelled) { // I2 : ouverture supplantée
      calPhase = 'failed';
      setCalStatus('Caméra interrompue. Réessaie.', true);
      return;
    }
    setCalStatus('Fais 3 fa’arapu naturels. On s’occupe du reste.');
    updateCalSkip();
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

/** Affiche la caméra live sur le stage du run (prévisualisation pendant la session). */
function attachVideoToStage() {
  coreAttachVideoToStage(video, overlay);
}

/** Ancre les émojis magiques sur la même surface (transform) que la vidéo du run-stage. */
function updateMagicSurface() {
  coreUpdateMagicSurface();
}

/** Dessine le squelette sur l'overlay canvas (calibration uniquement)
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
  // Resize uniquement si nécessaire (réinitialise le contexte)
  if (overlay.width !== pw) overlay.width = pw;
  if (overlay.height !== ph) overlay.height = ph;
  const ctx = overlay.getContext('2d');
  ctx.setTransform(d, 0, 0, d, 0, 0);
  ctx.clearRect(0, 0, r.width, r.height);
  if (!lm) return;
  // Le miroir front est déjà appliqué via CSS scaleX sur vidéo + canvas → pas de double inversion.
  drawSkeleton(ctx, lm, {
    sourceWidth: video.videoWidth,
    sourceHeight: video.videoHeight,
    width: r.width,
    height: r.height,
    fit: getCameraState().fit || 'cover',
    mirrored: false
  }, { isCalibrating });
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

  // --- Validation de pose (P0.C + P1-10) : mêmes seuils que Challenge ---
  const base = baseCalibrationChecks(sig) || { pose: visMin > 0.5, angle: deg <= 35, frame: inFrame, size: (sig.bodyPx || 0) >= CAL_MIN_BODY_PX };
  // Échantillonnage lumière FPS-indépendant (2 Hz)
  if (t - lastLightSample >= CAL.LIGHT_SAMPLE_MS) {
    lastLightSample = t;
    const lightInfo = estimateLightLevel(currentVisibleView());
    if (lightInfo) {
      const lightOk = isLightOk(lightInfo);
      base.light = lightOk;
      if (!lightOk) { if (funLowLightSince === null) funLowLightSince = t; }
      else funLowLightSince = null;
    } else {
      base.light = true;
      funLowLightSince = null;
    }
  } else {
    base.light = funLowLightSince === null;
  }
  // Avertissement « lumière faible » après 2 s continues (#light-warning, I5)
  $('#light-warning')?.classList.toggle('hidden',
    !(funLowLightSince !== null && t - funLowLightSince > CAL.LOW_LIGHT_WARNING_MS));
  // Cadrage complet temporel
  if (fullBodyFramed) {
    if (funFullBodyOkSince === null) funFullBodyOkSince = t;
    funFullBodyMissSince = null;
  } else {
    if (funFullBodyMissSince === null) funFullBodyMissSince = t;
    if (t - funFullBodyMissSince >= CAL.FULLBODY_MISS_MS) funFullBodyOkSince = null;
  }
  const bodyFramedStable = funFullBodyOkSince !== null && t - funFullBodyOkSince >= CAL.FULLBODY_STABLE_MS;

  // « still » FPS-indépendant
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
  const checks = {
    pose: base.pose,
    angle: base.angle,
    frame: base.frame,
    light: base.light !== false,
    still: stillSince !== null && t - stillSince >= CAL.STILL_MS,
    size: base.size
  };
  ['pose', 'angle', 'frame', 'light', 'still', 'size'].forEach((k) => {
    const el = document.querySelector(`[data-check="${k}"]`);
    if (el) el.classList.toggle('ok', checks[k] ?? true);
  });

  // Même précondition que Challenge : une pose stable avant d'apprendre le
  // mouvement évite de calibrer sur une entrée en scène ou une caméra figée.
  const poseValid = checks.pose && checks.frame && checks.angle;
  if (!poseValid) {
    calReady = false;
    calReadySince = null;
    stillSince = null;
    calCenter = null;
    setCalStatus(!checks.pose ? 'Améliore la lumière et garde tout le corps visible.'
      : !checks.frame ? 'Recule un peu pour garder pieds et épaules dans le cadre.'
        : 'Place-toi davantage face à la caméra.');
    return;
  }
  if (!checks.light) {
    setCalStatus('Lumière insuffisante ou contre-jour. Éclaire mieux ton visage.');
    return;
  }
  if (!checks.size) {
    setCalStatus('Rapproche-toi : ton corps est trop petit dans l’image pour une calibration fiable.');
    return;
  }
  if (!bodyFramedStable) {
    setCalStatus('Recule-toi un peu pour voir les pieds et la tête.');
  }
  if (!calReady) {
    if (!checks.still) {
      setCalStatus('Reste immobile un instant pour stabiliser la calibration.');
      calReadySince = null;
      return;
    }
    calReady = true;
    calReadySince = t;
    // MOD-01 : le délai de calibration ne court qu'une fois le cadrage valide.
    calStart = t;
    setCalStatus('C’est bon. Fais 3 à 5 fa’arapu amples et réguliers.');
  }
  if (calReadySince === null) calReadySince = t;
  if (t - calReadySince < CAL.VALID_MS) return; // fenêtre stable insuffisante

  // Envoyer au counter seulement des frames valides de la session courante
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
      // médiane invalide → on recommence proprement
      calPhase = 'failed';
      setCalStatus('Mouvements trop irréguliers. Recommence plus lentement et plus amplement.', true);
      const failTok = calSessionToken;
      setTimeout(() => {
        if (failTok === calSessionToken && router.current === 'calibration') enterFunCalibration(true);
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
      startFunCountdown();
    }, CAL.SUCCESS_DELAY_MS);
  } else if (calTimeoutElapsed(t, calStart) && n < CAL.MIN_CYCLES) {
    // MOD-01 : boucle relancée après le délai ; « Réessayer » reste visible.
    calPhase = 'retrying';
    retryPinned = true;
    setCalStatus('Aucun mouvement détecté. Répète les fa’arapu plus amples.', true);
    const failToken = calSessionToken;
    setTimeout(() => {
      if (failToken !== calSessionToken || router.current !== 'calibration' || calPhase !== 'retrying') return;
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

function startFunCountdown() {
  stopCalLoop();
  calPhase = 'done';
  router.show('countdown', { transition: 'forward', replace: true });
  coreStartCountdown({ mode: MODE, onGo: startFunRun, tokenRef: funCountdownTok });
}

/* ---------- Run Fun ---------- */

function startFunWatchdog() {
  // P2-3 : le timer ne doit PAS dépendre des frames vidéo (si le flux se fige,
  // la session se termine quand même). MOD-18 : départ monotone converti.
  startWatchdog({
    startAt: () => epochFromPerf(fun.startAt),
    duration: () => fun.duration,
    isRunning: () => funRunning,
    onFinish: () => finishFun(),
    ref: funWatchdogRef
  });
}

function startFunRun() {
  router.show('run', { transition: 'forward', replace: true });
  attachVideoToStage();
  calPhase = null;
  const target = getActiveChallenge();
  fun.runBoostMultiplier = target?.mode === MODE ? target.boostMultiplier : currentBoost(fun.totalCumul)?.mult ?? 1;
  fun.points = 0;
  fun.displayPoints = 0;
  fun.startAt = performance.now();
  fun.fpsWindow = [];
  fun.activeTypes = new Set();
  fun.typeEvents = [];
  fun.varietyTypes = new Set();
  fun.varietySince = Date.now();
  fun.riffWindow = [];
  fun.activeChallenge = null;
  fun.challengeUntil = 0;
  fun.challengeDone = false;
  fun.challengeCount = 0;
  fun.challengesWon = 0;
  fun.prevLm = null;
  fun.prevT = null;      // P1.C : repart de zéro (pas de dt abusif au 1er tick)
  fun.lastMovementT = 0; // P1.C bis : reset du gate entre deux runs
  fun.lastMoveSlot = -1; // P1.C bis : reset du créneau (état module partagé)
  magic.resetSmooth();   // lissage effort remis à zéro (pas de densité héritée d'un run précédent)
  fun.typeActiveUntil = {}; // P1-1 : fenêtre de types actifs remise à neuf
  funSmooth = null;       // P2-4 : filtres OneEuro neufs par run
  partialBody.reset();
  renderPartialBody(false);
  funRunning = true;      // P1.D : cycle de vie de la boucle
  setPwaSessionActive(true);
  funFinishing = false;
  resetLiveCombo();
  setVisibilityActive(true);

  // Mode Magique : non désactivable en Fun, toujours actif, 2× (CDC §13.2/§13.6)
  magic.setEnabled(true);
  magic.setFunBoost(true);
  updateMagicSurface();

  // Attacher le canvas magique au stage du run
  attachMagicCanvas();

  startRec();
  fun.audioIncluded = false;
  startFunLoop();
  startFunWatchdog();
  showToast('🎉 Danse libre ! Accumule des points Fun !', 2500);
  earcon('go');
}

function startFunLoop() {
  coreStartRunLoop({ tick: tickFun, isRunning: () => funRunning, handles: fun });
}

function stopFunLoop() {
  coreStopRunLoop(fun, funWatchdogRef);
}

function funFps(t) {
  return fpsFrom(fun.fpsWindow, t);
}

/* ---------- Lissage OneEuro pour la détection (P2-4) ---------- */

const SMOOTH_JOINTS = [0, 11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28];
let funSmooth = null;

function resetFunTracking() {
  fun.prevLm = null;
  fun.prevT = null;
  funSmooth = null;
  fun.activeTypes = new Set();
  fun.typeActiveUntil = {};
}

/** Lisse les joints utilisés par la détection Fun (réduit les faux types de
 *  mouvement dus au tremblement de la pose). Remis à neuf à chaque run. */
function smoothForDetection(lm, t) {
  if (!funSmooth) {
    funSmooth = {};
    for (const i of SMOOTH_JOINTS) funSmooth[i] = { x: new OneEuro(1, 0.007), y: new OneEuro(1, 0.007) };
  }
  return lm.map((p, i) => {
    const f = funSmooth[i];
    if (!p || !f) return p;
    return { ...p, x: f.x.filter(p.x, t), y: f.y.filter(p.y, t) };
  });
}

/** Score Fun d'un événement (CDC §6.10) */
function scoreEvent(types, now) {
  const isCombine = types.size >= 2;
  const typeId = isCombine ? 'combine' : [...types][0];
  const base = isCombine ? MOVE_TYPES.combine.base : (MOVE_TYPES[typeId]?.base ?? 10);

  // Cadence (vitesse) : événements de mouvement par seconde
  fun.typeEvents.push({ t: now, type: typeId });
  while (fun.typeEvents.length && now - fun.typeEvents[0].t > 3000) fun.typeEvents.shift();
  const eventsPerSec = fun.typeEvents.length / 3;
  let cadMult = 1.0;
  if (eventsPerSec >= 3) cadMult = 2.0;
  else if (eventsPerSec >= 1) cadMult = 1.5;

  // Variété (combo) : types différents dans la fenêtre 30s
  if (now - fun.varietySince > 30000) {
    fun.varietyTypes = new Set();
    fun.varietySince = now;
  }
  for (const t of types) fun.varietyTypes.add(t);
  const varietyCount = fun.varietyTypes.size;
  let varMult = 1.0;
  if (varietyCount >= 4) varMult = 2.5;
  else if (varietyCount === 3) varMult = 2.0;
  else if (varietyCount === 2) varMult = 1.5;

  // Bonus de riff (enchaînement rapide de types différents, fenêtre 3s)
  fun.riffWindow.push({ t: now, type: typeId });
  while (fun.riffWindow.length && now - fun.riffWindow[0].t > 3000) fun.riffWindow.shift();
  const distinct = new Set(fun.riffWindow.map((r) => r.type)).size;
  let riff = 0;
  if (distinct >= 4) riff = 20;
  else if (distinct === 3) riff = 10;
  else if (distinct === 2) riff = 5;

  // Défi actif — le multiplicateur ne s'applique QUE si le défi est en cours (state active)
  let challMult = 1;
  if (fun.activeChallenge && now < fun.challengeUntil && fun.activeChallenge.state === 'active') {
    challMult = fun.activeChallenge.mult;
  }

  // Boost persistant
  const boostMult = fun.runBoostMultiplier;

  const points = Math.round((base + riff) * cadMult * varMult * challMult * boostMult);
  return { points, base, riff, cadMult, varMult, challMult, boostMult, isCombine };
}

const FUN_REQUIRED_JOINTS = [0, 11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28];

function tickFun(t) {
  const fps = funFps(t);
  const res = detect(t);
  const lm = res?.landmarks;
  setLastLandmarks(lm);
  setSharedLm(lm);
  const nowPerf = performance.now();
  let visOk = false;
  if (lm && !res.cached) {
    const sampleT = sampleTimestamp(res, t);
    if (hasTrackingGap(fun.prevT, sampleT)) resetFunTracking();
    if (FUN_REQUIRED_JOINTS.some((i) => !lm[i] || !Number.isFinite(lm[i].x) || !Number.isFinite(lm[i].y))) {
      resetFunTracking();
    } else {
      // P2-4 : détection sur landmarks lissés (bruit de pose atténué)
      const slm = smoothForDetection(lm, sampleT);
      const sig = buildSignal(slm, res.worldLandmarks, currentVisibleView());
      visOk = Boolean(sig && sig.visMin >= RUN.MIN_VIS);
      // P1-06 : garde visibilité minimale en run sans bloquer timer/paintRec
      if (visOk && sampleT >= fun.startAt && sampleT <= fun.startAt + fun.duration) {
        processFunMove(lm, slm, sig, sampleT);
      }
    }
  }
  if (!res?.cached && !visOk) resetFunTracking();
  // MOD-11 : pas de points (visibilité insuffisante) → indicateur visible.
  // Une pose en cache ne change pas l'état (ni preuve de perte, ni de retour).
  if (!res?.cached) renderPartialBody(partialBody.update(nowPerf, visOk));

  drawOverlay();

  // Affichage points Fun (compteur animé)
  fun.displayPoints += Math.ceil((fun.points - fun.displayPoints) * 0.15);
  const scoreEl = $('#run-score');
  if (scoreEl) scoreEl.textContent = String(Math.floor(fun.displayPoints));
  const labelEl = $('#run-label');
  if (labelEl) labelEl.textContent = 'PTS FUN';

  // Timer (MOD-18 : horloge monotone)
  const remain = Math.max(0, fun.duration - (nowPerf - fun.startAt));
  const timer = $('#run-timer');
  if (timer) {
    timer.textContent = (remain / 1000).toFixed(1) + 's';
    timer.classList.toggle('warning', remain < RUN.TIMER_WARNING_MS && remain >= RUN.TIMER_DANGER_MS);
    timer.classList.toggle('danger', remain < RUN.TIMER_DANGER_MS);
  }

  paintRec({ landmarks: lm, count: Math.floor(fun.displayPoints), startAt: epochFromPerf(fun.startAt, nowPerf), duration: fun.duration, fps, label: 'PTS FUN' });

  if (remain <= 0) finishFun();
}

/** Détection de mouvement, score et effets d'une frame valide. */
function processFunMove(lm, slm, sig, t) {
  // torso approximatif pour normaliser les vélocités
  const torso = Math.hypot(
    (slm[11].x + slm[12].x) / 2 - (slm[23].x + slm[24].x) / 2,
    (slm[11].y + slm[12].y) / 2 - (slm[23].y + slm[24].y) / 2
  ) || 1e-3;
  // Détection étendue (P1-2) : tête, bassin, bras, mains, genoux, jambes.
  // Retourne aussi `speeds` (vélocité par joint) pour ancrer les effets.
  const { types, speeds } = detectMoveTypes(slm, torso, t, fun);

  // Déclencheurs gestuels magiques avancés (hanches, mains, clap, poussière bras+jambes)
  magic.processLandmarks(lm);

  // P1-1 : fenêtre glissante 500 ms des types encore actifs
  const nowActive = Date.now();
  for (const ty of types) fun.typeActiveUntil[ty] = nowActive + 500;
  fun.activeTypes = new Set(Object.keys(fun.typeActiveUntil).filter((k) => fun.typeActiveUntil[k] >= nowActive));

  // P0-5 : surface magique réessayée tant que la vidéo n'a pas de dimensions
  if (video.videoWidth > 0 && !magic.hasTransform) updateMagicSurface();

  // P1.C bis : gate d'événements par CRÉNEAU de temps de trajectoire (150 ms),
  // indépendant de la grille de frames (score identique à 15/30/60 fps).
  if (types.size > 0 && Math.floor(t / MOVE_SLOT_MS) > fun.lastMoveSlot) {
    fun.lastMoveSlot = Math.floor(t / MOVE_SLOT_MS);
    fun.lastMovementT = t;
    // Fenêtres de score chronométrées sur le DÉBUT du créneau (mêmes horloges
    // pour les 3 FPS, même époque Date.now).
    const slotStart = fun.lastMoveSlot * MOVE_SLOT_MS;
    const now = Date.now() - (t - slotStart);
    // MOD-08 : points AVANT l'événement (score + éventuel défi réussi), pour
    // calculer les centaines franchies sans y inclure le bonus lui-même.
    const pointsBefore = fun.points;
    // Le type d'un geste oscillant ne disparaît pas à chaque sommet où sa
    // vitesse instantanée s'annule. Utiliser la même fenêtre de 500 ms que
    // l'affichage évite d'alterner artificiellement « bassin » / « combiné »
    // selon la première frame du créneau (et de créer un faux bonus de riff).
    // La garde `types.size > 0` exige toujours du mouvement frais ; les types
    // mémorisés seuls ne rapportent rien et resetFunTracking les efface.
    const score = scoreEvent(fun.activeTypes, now);
    fun.points += score.points;

    // P0 §7 : progression du défi actif (condition mesurable)
    advanceChallenge(types, now);

    // Mode Magique : spawn depuis le JOINT LE PLUS RAPIDE (P1-3).
    let anchorIdx = 23;
    let best = 0;
    for (const [i, v] of speeds) if (v > best) { best = v; anchorIdx = i; }
    const anchor = lm[anchorIdx] || lm[23];
    const effortRaw = Math.min(1, Math.max(0, (best - 0.5) / 2.5));
    // Lissage temporel ADAPTATIF : la densité du spawn ne clignote pas.
    const effort = magic.smooth('effort', effortRaw);
    magic.trigger(anchor, 1 + Math.round(effort * 4));

    // Bonus de centaine (CDC §6.10) : +10 par centaine franchie — MOD-08 :
    // calculé avant ajout du bonus, et pour CHAQUE centaine franchie.
    const century = centuryBonus(pointsBefore, fun.points);
    if (century.bonus > 0) {
      fun.points += century.bonus;
      magic.explosionAtNormalized(anchor, 12, effort);
      triggerHaptic([20, 40, 20]);
      earcon('dizaine');
      showToast(`🎉 +${century.bonus} : cap des ${Math.floor((fun.points - century.bonus) / 100) * 100} pts !`, 2500);
    }

    // Défi surprise aléatoire (≥1 par session, CDC FN-04)
    maybeSpawnChallenge(now);
  }

  // Accélération → traînée d'effets supplémentaires
  if (sig.deg !== undefined && sig.deg <= 35 && fun.activeTypes.size >= 2) {
    magic.trigger(lm[23], 3);
  }
}

function maybeSpawnChallenge(now) {
  if (fun.activeChallenge && now < fun.challengeUntil && fun.activeChallenge.state === 'active') return;
  // P1.C : garantir ≥1 défi par session ; machine d'état P0 §7.
  const elapsed = performance.now() - fun.startAt;
  const force = fun.challengeCount === 0 && elapsed > FIRST_CHALLENGE_AFTER_MS;
  if (!force && Math.random() > CHALLENGE_SPAWN_P) return; // suivants : probabilistes
  const pick = CHALLENGES[Math.floor(Math.random() * CHALLENGES.length)];
  fun.activeChallenge = {
    ...pick,
    progress: 0,
    state: 'active',     // pending → active → succeeded | failed | expired
    startAt: now
  };
  fun.challengeUntil = now + CHALLENGE_DURATION_MS;
  fun.challengeDone = false;
  fun.challengeCount++;
  showToast(`🎯 Défi : ${pick.label} (×${pick.mult})`, 2500);
  earcon('tada');
}

/** Fait progresser le défi actif et détecte réussite/échec. Retourne true si un défi vient de réussir. */
function advanceChallenge(types, now) {
  const ch = fun.activeChallenge;
  if (!ch || ch.state !== 'active') return false;
  if (now >= fun.challengeUntil) {
    ch.state = 'expired'; // délai écoulé sans condition remplie
    return false;
  }
  ch.progress += challengeProgress(ch, types);
  if (ch.progress >= ch.need) {
    ch.state = 'succeeded';
    fun.challengeDone = true;
    fun.challengesWon++; // MOD-08 : compteur cumulatif (persisté en fin de session)
    fun.points += CHALLENGE_BONUS; // bonus réel de réussite (≠ "défi encore affiché")
    triggerHaptic([30, 50, 30]);
    earcon('tada');
    showToast(`🎯 Défi réussi : +${CHALLENGE_BONUS} !`, 2500);
    return true;
  }
  return false;
}

/**
 * Finalisation unique et idempotente (timer, Stop, Back, erreur).
 * I4 / DAT-01 / MOD-06 / DAT-09 : stopRec → résultat → saveSession (attendu)
 * → cumul Fun (seulement si la session est bien enregistrée) → vidéo → rendu
 * → navigation ; setPwaSessionActive(false) en finally.
 */
function finishFun({ interrupted = false } = {}) {
  if (funFinishing) return funFinishPromise;
  funFinishing = true;
  funRunning = false;
  resetLiveCombo();
  setVisibilityActive(false);
  stopFunLoop();
  partialBody.reset();
  renderPartialBody(false);
  const timing = sessionTiming(fun.startAt, fun.duration);
  const runKey = metricKeyOf({ mode: MODE, duration: fun.duration, metricVersion: FUN_METRIC_VERSION });
  const recBefore = getRecord(MODE, runKey); // lu AVANT la sauvegarde

  funFinishPromise = finalizeSession({
    interrupted,
    stopRecording: () => stopRec(),
    onInterrupted: () => {
      magic.setEnabled(false);
      closeCamera();
      showToast('Session interrompue. Aucun score n’a été enregistré.');
      router.show('home', { transition: 'back' });
    },
    buildResult: (blob) => {
      const total = fun.points;
      fun.result = {
        id: String(Date.now()), // ID commun vidéo + session (replay dans l'Historique)
        mode: MODE,
        score: total,
        boostMultiplier: fun.runBoostMultiplier,
        metric: 'fun',
        metricVersion: FUN_METRIC_VERSION,
        count: total,
        recordBreak: timing.completed && total > 0 && total > recBefore,
        duration: fun.duration,
        ...timing,
        date: new Date().toISOString(),
        metricKey: runKey,
        challengesWon: fun.challengesWon,
        audioIncluded: false,
        blob
      };
      return fun.result;
    },
    persist: async (r) => {
      await saveSession({
        id: r.id,
        mode: MODE,
        metricVersion: r.metricVersion,
        score: r.score,
        pointsFun: r.score,
        boostMultiplier: r.boostMultiplier,
        challengesWon: r.challengesWon,
        cadence: 0,
        regularity: 0,
        duration: r.duration,
        elapsedDuration: r.elapsedDuration,
        completed: r.completed,
        date: r.date,
        recordBreak: r.recordBreak,
        metricKey: r.metricKey,
        audioIncluded: r.audioIncluded
      });
      // MOD-06 : le cumul Fun (boosts) n'avance que si la session est réellement
      // enregistrée — jamais de boost gagné sur une session perdue (quota).
      const persisted = getHistory().some((s) => String(s.id) === String(r.id));
      if (persisted) {
        const newCumul = fun.totalCumul + r.score;
        if (set(KEYS_FUN_TOTAL, newCumul)) fun.totalCumul = newCumul;
      }
    },
    persistVideo: async (r, blob) => {
      if (!blob) return;
      // Persistance vidéo IndexedDB (5 dernières, auto-suppression — VI-04)
      try {
        await saveVideo(r.id, blob, { mode: MODE });
        await trimVideos(5);
      } catch { showToast('Replay non sauvegardé, score conservé. Le stockage vidéo est indisponible.'); }
    },
    render: (r) => {
      magic.setEnabled(false);
      earcon('fin');
      // P0 5.4 : fermer la caméra AVANT d'afficher Résultat (zéro track actif hors run)
      closeCamera();
      renderFunResult(r);
    },
    show: () => router.show('result', { transition: 'forward', replace: true }),
    onError: (error, r) => {
      magic.setEnabled(false);
      closeCamera();
      showToast('La session n’a pas pu être enregistrée correctement.');
      if (r) {
        try {
          renderFunResult(r);
          router.show('result', { transition: 'forward', replace: true });
          return;
        } catch { /* rendu impossible → accueil */ }
      }
      router.show('home', { transition: 'back' });
    },
    release: () => setPwaSessionActive(false)
  });
  return funFinishPromise;
}

function renderFunResult(r) {
  renderChallengeOutcome(r);
  $('#result-score').textContent = '0';
  animateScore(r.score);
  renderArcadeRank(r);
  renderCoach({ ...r, recordBreak: r.recordBreak });
  $('#result-label').textContent = 'points Fun';
  $('#result-record').classList.toggle('hidden', !r.recordBreak);
  // UI-19 : libellés cohérents avec les valeurs affichées (cumul de points, boost).
  const cadenceLabel = $('#result-cadence')?.previousElementSibling;
  const regLabel = $('#result-regularite')?.previousElementSibling;
  if (cadenceLabel) cadenceLabel.textContent = 'Cumul Fun';
  if (regLabel) regLabel.textContent = 'Boost';
  $('#result-cadence').textContent = `${fun.totalCumul} pts`;
  $('#result-regularite').textContent = `×${r.boostMultiplier ?? 1} pendant cette session`;
  $('#result-mode').textContent = 'Fun · Danse libre';
  $('#result-tempo').textContent = formatSessionDuration(r);
  $('#result-audio').textContent = r.audioIncluded ? 'Inclus' : 'Vidéo seule';

  const wrap = $('#result-replay');
  if (r.blob) {
    const v = $('#replay-video');
    // P0 5.4 : révoquer l'ancienne Object URL avant d'en créer une nouvelle
    if (fun.lastReplayUrl) URL.revokeObjectURL(fun.lastReplayUrl);
    fun.lastReplayUrl = URL.createObjectURL(r.blob);
    v.src = fun.lastReplayUrl;
    v.loop = getSettings().loopVideo !== false;
    wrap.classList.remove('hidden');
    $('#result-replay-empty')?.classList.add('hidden');
  } else {
    wrap.classList.add('hidden');
    $('#result-replay-empty')?.classList.remove('hidden');
  }
}

/* ---------- Init ---------- */

/** Révoque l'Object URL du replay Fun (critère 12). Appelé sur tous les
 *  chemins de sortie du résultat (retry, home, back matériel). */
function releaseFunReplay() {
  if (fun.lastReplayUrl) {
    URL.revokeObjectURL(fun.lastReplayUrl);
    fun.lastReplayUrl = null;
    const v = $('#replay-video');
    if (v) v.src = '';
  }
  // P4 : résultat quitté — libérer le doublon du blob enregistré et la
  // référence du résultat (la vidéo vit déjà en IndexedDB).
  releaseRecordingBlob();
  fun.result = null;
}

/** DAT-18 : `shared` uniquement pour un vrai partage système. */
async function onShare(kind, action) {
  if (!fun.result) return;
  try {
    const res = await action(fun.result);
    const fb = shareFeedback(res, kind);
    if (fb.shared) updateSession(fun.result.id, { shared: true });
    if (fb.message) showToast(fb.message);
  } catch {
    showToast(kind === 'vs' ? 'Impossible de générer le lien de défi.'
      : kind === 'video' ? 'Impossible de partager ce replay vidéo.'
        : 'Impossible de préparer la carte de partage.');
  }
}

/** MOD-04 : départ direct — jeton + écran vérifiés après chaque await ; I2. */
async function onFunLaunch(event) {
  const launchButton = event.currentTarget;
  if (launching) return;
  launchButton.disabled = true;
  launchButton.setAttribute('aria-busy', 'true');
  // P0-3 : calibration absente OU invalide pour la caméra courante → calibrer
  const cal = getCalibrationForCamera(getCameraState());
  if (needsRecalibration(cal, getCameraState())) {
    if (cal) showToast('Caméra changée — recalibration nécessaire.');
    enterFunCalibration(); // MOD-03 : le CTA sera réactivé au retour sur la config
    return;
  }
  // Départ direct : on ouvre quand même caméra + modèle avant le countdown
  launching = true;
  const token = ++calSessionToken;
  try {
    const res = await startCamera(token);
    if (token !== calSessionToken) return;
    if (router.current !== 'fun-config' || !isActiveMode()) {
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
    startFunCountdown();
  } finally {
    launching = false;
    if (router.current === 'fun-config') resetLaunchButton();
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
    abandonFun({ closeCam: false }); // MOD-02 : abandon commun (la nouvelle caméra reste ouverte)
    showToast('Caméra changée — recalibration nécessaire.');
    enterFunCalibration(true);
  } else if (router.current === 'calibration') {
    enterFunCalibration(true);
  }
}

function initFun() {
  const guarded = (fn) => (...a) => {
    if (!isActiveMode()) return;
    fn(...a);
  };

  fun.duration = 30000;
  $('#fun-back')?.addEventListener('click', guarded(() => router.back()));
  $('#fun-cta')?.addEventListener('click', guarded(onFunLaunch));

  // Boutons partagés
  $('#cal-retry')?.addEventListener('click', guarded(() => {
    closeCamera();
    enterFunCalibration(true); // remplace l'écran courant : pile bornée
  }));
  $('#cal-skip')?.addEventListener('click', guarded(() => {
    // P0-3 : skip autorisé seulement si la calib est valide pour la caméra courante
    if (hasValidCalibration()) {
      startFunCountdown();
    } else {
      setCalStatus('Calibration requise au premier lancement.', true);
    }
  }));
  $('#cal-flip')?.addEventListener('click', guarded(onFlipCamera));
  // Le nettoyage (abandon) est fait par le hook onBack('calibration').
  $('#cal-back')?.addEventListener('click', guarded(() => router.back()));
  // Nettoyage quand on quitte le flux par back (bouton matériel / geste / UI)
  router.onBack('calibration', guarded(() => abandonFun()));
  router.onBack('fun-config', guarded(() => { calSessionToken++; })); // MOD-04
  router.onBack('countdown', guarded(() => abandonFun()));
  router.onBack('run', guarded(() => abandonFun()));
  router.onBack('result', guarded(() => {
    magic.setEnabled(false);
    closeCamera();
    releaseFunReplay(); // P0 §10 : révoquer l'Object URL du replay à la fermeture
  }));
  $('#run-stop')?.addEventListener('click', guarded(() => {
    stopFunLoop();
    finishFun();
  }));
  $('#result-retry')?.addEventListener('click', guarded(() => {
    releaseFunReplay();
    closeCamera();
    enterFunCalibration(true); // remplace le résultat : la pile reste bornée
  }));
  $('#run-flip')?.addEventListener('click', guarded(onFlipCamera));
  $('#result-home')?.addEventListener('click', guarded(() => {
    releaseFunReplay(); // critère 12 : zéro URL orpheline (show() direct ≠ onBack)
    closeCamera();
    magic.setEnabled(false);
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

export { initFun, renderFunConfig, setFunConfig };
