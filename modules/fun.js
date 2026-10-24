/* ============================================================
   ORI-CHALLENGE — FUN (Feature 4 : Mode Fun)
   Source : PLAN-REFONTE §6.10, §13.6
   Pas de comptage de fa'arapu : points Fun récompensant
   complexité × vitesse × variété (+ riff, défis, boosts).
   Boosts persistants : ×1.25 (500), ×1.5 (2000), ×2 (6000).
   ============================================================ */

import { router } from './router.js';
import { state } from './state.js';
import {
  getCalibrationForCamera, saveCalibration, saveSession, updateSession, getRecord, getSettings,
  get, set, saveVideo, trimVideos, metricKeyOf, KEYS
} from './storage.js';
import { setSharedLm, getSharedLm, clearSharedLm } from './pose-share.js';
import {
  animateScore, renderArcadeRank, renderCoach, resetLiveCombo, updateLiveCombo, triggerHaptic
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
  totalCumul: 0,        // points Fun cumulés (toutes sessions)
  startAt: 0,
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
  lastMovementT: 0,
  lastMoveSlot: -1,  // P1.C bis : créneau 150 ms du gate d'événements (FPS-indépendant)
  prevT: null,        // P1.C : timestamp précédent (ms) pour vélocités/s (sentinelle null)
  typeActiveUntil: {}, // P1-1 : fenêtre 500 ms des types encore actifs
  result: null,
  prevLm: null,
  lastReplayUrl: null // P0 5.4 : Object URL replay (révoquée au remplacement)
};

const $ = (s) => document.querySelector(s);

/* ---------- Config Fun ---------- */

function renderFunConfig() {
  const launchButton = $('#fun-cta');
  if (launchButton) { launchButton.disabled = false; launchButton.removeAttribute('aria-busy'); }
  const total = get(KEYS_FUN_TOTAL, 0);
  fun.totalCumul = total;
  const boost = currentBoost(total);
  $('#fun-record').textContent = boost
    ? `Boost actif : ×${boost.mult} (${total} pts cumulés)`
    : `${total} pts cumulés — débloque ×1.25 à 500`;
  renderFunDuration();
}

function renderFunDuration() {
  const wrap = $('#fun-duration');
  if (!wrap) return;
  wrap.innerHTML = '';
  for (const d of [15, 30, 60]) {
    const b = document.createElement('button');
    b.className = 'pill' + (fun.duration === d * 1000 ? ' selected' : '');
    b.textContent = `${d}s`;
    b.addEventListener('click', () => {
      fun.duration = d * 1000;
      renderFunDuration();
    });
    wrap.appendChild(b);
  }
}

function currentBoost(total) {
  let boost = null;
  for (const b of BOOSTS) {
    if (total >= b.at) boost = b;
  }
  return boost;
}

/* ---------- Flux (calibration + countdown partagés) ---------- */

let calPhase = null;
const calHandles = { vfc: null, raf: null }; // handles rVFC/RAF (session-core)
let calStart = 0;
let calSessionToken = 0; // cause P0.B : ignore les callbacks/anciens de session précédente
let calValidFrames = 0;  // cause P0.C : fenêtre stable de frames valides avant d'envoyer au counter (legacy)
let calReady = false;     // pose stable initiale obligatoire
let calReadySince = null; // P1-03 : fenêtre valide 10 frames → ~400ms
let calCenter = null;    // P2-1 : centre du corps (check « still »)
let stillSince = null; // P1-03 : remplace calStillFrames 15 → 600ms
let calStillFrames = 0;  // P2-1 : frames consécutives stables (legacy)
let lastLightSample = -Infinity; // P1-03 : remplace funLightSampleCounter 30 → 500ms
// P1-10 : mêmes garanties que Challenge (taille, lumière, cadrage)
let funLightSampleCounter = 0; // legacy
let funLowLightSince = null;
let funFullBodyOkStreak = 0;
let funFullBodyMissStreak = 0;
let funFullBodyOkSince = null; // P1-03 : 7 frames → 300ms stable
let funFullBodyMissSince = null; // P1-03 : miss 3 → 125ms
const CAL_VALID_MS = 400;
const STILL_MS = 600;
const LIGHT_SAMPLE_MS = 500;
const FULLBODY_STABLE_MS = 300;
const FULLBODY_MISS_MS = 125;
let launching = false; // anti double-trigger du départ direct
let funRunning = false;   // P1.D : la boucle run tourne
let funFinishing = false; // P1.D : la finalisation est en cours / a eu lieu
let funFinishPromise = null;
const funCountdownTok = { value: 0 }; // P0 5.2 : annulation du countdown Fun (session-core)
const funWatchdogRef = { id: null };  // P2-3 : watchdog de fin de run (session-core)

document.addEventListener('ori-visibility-resumed', (event) => {
  const delta = Math.max(0, Number(event.detail?.delta) || 0);
  if (!funRunning) {
    if (calPhase === 'learning') {
      calStart += delta;
      startCalLoop();
    } else if (router.current === 'countdown') {
      funCountdownTok.value++;
      startFunCountdown();
    }
    return;
  }
  fun.startAt += delta;
  fun.varietySince += delta;
  fun.challengeUntil += delta;
  startFunLoop();
});
document.addEventListener('ori-visibility-abort', () => {
  if (funRunning) finishFun({ interrupted: true });
  else if (calPhase === 'learning' || router.current === 'countdown') {
    stopCalLoop();
    funCountdownTok.value++;
    setVisibilityActive(false);
    closeCamera();
    router.show('home', { transition: 'back', replace: true });
    showToast('Session interrompue. Aucun score n’a été enregistré.');
  }
});
document.addEventListener('ori-analysis-error', () => {
  if (funRunning) {
    finishFun({ interrupted: true });
    return;
  }
  if (calPhase) {
    stopCalLoop();
    calPhase = 'failed';
    setCalStatus('Analyse momentanément indisponible. Réessaie.', true);
  }
});

function enterFunCalibration(replace = false) {
  // --- Réinitialisation complète de l'état de calibration (P0.B) ---
  stopCalLoop();                 // coupe l'ancienne boucle + ses callbacks
  calHandles.vfc = calHandles.raf = null;
  counter.reset();               // zéro cycle, filtres remis à neuf
  counter.speed = 'standard';    // profil neutre pour la calibration
  calStart = 0;
  calValidFrames = 0;
  calReadySince = null;
  calCenter = null;
  stillSince = null;
  calStillFrames = 0;
  calReady = false;
  funLightSampleCounter = 0;
  lastLightSample = -Infinity;
  funLowLightSince = null;
  funFullBodyOkStreak = 0;
  funFullBodyMissStreak = 0;
  funFullBodyOkSince = null;
  funFullBodyMissSince = null;
  fun.prevLm = null;
  calSessionToken++;             // toute callback async/detection d'avant est ignorée
  const token = calSessionToken;

  router.show('calibration', { transition: 'forward', replace });
  setVisibilityActive(true);
  calPhase = 'learning';
  setCalStatus('Préparation…');
  updateCalSkip();
  const progress = $('#cal-progress');
  if (progress) progress.textContent = '0/5';
  ['pose','angle','frame','light','still','size'].forEach((k) => {
    const el = document.querySelector(`[data-check="${k}"]`);
    if (el) el.classList.remove('ok');
  });

  startCamera().then(() => {
    if (token !== calSessionToken || calPhase === 'failed') return; // session périmée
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

/** Affiche la caméra live sur le stage du run (prévisualisation pendant la session). */
function attachVideoToStage() {
  coreAttachVideoToStage(video, overlay);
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
  // Resize uniquement si nécessaire (réinitialise le contexte)
  if (overlay.width !== pw) overlay.width = pw;
  if (overlay.height !== ph) overlay.height = ph;
  const ctx = overlay.getContext('2d');
  ctx.setTransform(d, 0, 0, d, 0, 0);
  ctx.clearRect(0, 0, r.width, r.height);
  if (!lm) return;
  // Box en coordonnées CSS (la vidéo est en object-fit:cover → alignée au conteneur);
  // le miroir front est déjà appliqué via CSS scaleX sur vidéo + canvas → pas de double inversion.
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

// Réutilise le counter du mode Challenge pour la calibration (médiane 3 cycles)
const CAL_REQUIRED_VALID = 10; // frames stables requises avant d'accepter un échantillon (P0.C) legacy
// P1-03 : fenêtres temporelles
const CAL_VALID_MS_ALIAS = CAL_VALID_MS;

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

  // --- Validation de pose (P0.C + P1-10) : mêmes seuils que Challenge ---
  const base = baseCalibrationChecks(sig) || { pose: visMin > 0.5, angle: deg <= 35, frame: inFrame, size: (sig.bodyPx || 0) >= CAL_MIN_BODY_PX };
  // P1-03 : échantillonnage lumière FPS-indépendant (30 frames → 500ms)
  if (t - lastLightSample >= LIGHT_SAMPLE_MS) {
    lastLightSample = t;
    const lightInfo = estimateLightLevel(currentVisibleView());
    if (lightInfo) {
      const lightOk = isLightOk(lightInfo);
      base.light = lightOk;
      if (!lightOk) { if (funLowLightSince === null) funLowLightSince = t; }
      else funLowLightSince = null;
    } else {
      base.light = true;
    }
  } else {
    base.light = funLowLightSince === null;
  }
  // P1-03 : cadrage complet temporel (7 frames → 300ms, miss 3 → 125ms)
  if (fullBodyFramed) {
    if (funFullBodyOkSince === null) funFullBodyOkSince = t;
    funFullBodyMissSince = null;
    funFullBodyOkStreak = 7;
    funFullBodyMissStreak = 0;
  } else {
    if (funFullBodyMissSince === null) funFullBodyMissSince = t;
    if (t - funFullBodyMissSince >= FULLBODY_MISS_MS) {
      funFullBodyOkSince = null;
      funFullBodyOkStreak = 0;
    }
    funFullBodyMissStreak = 1;
  }
  const bodyFramedStable = funFullBodyOkSince !== null && t - funFullBodyOkSince >= FULLBODY_STABLE_MS;

  // P1-03 : « still » FPS-indépendant — remplace calStillFrames 15 → 600ms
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
  const checks = {
    pose: base.pose,
    angle: base.angle,
    frame: base.frame,
    light: base.light !== false,
    still: stillSince !== null && t - stillSince >= STILL_MS,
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
    calValidFrames = 0;
    calReady = false;
    calReadySince = null;
    stillSince = null;
    calStillFrames = 0;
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
      calValidFrames = 0;
      return;
    }
    calReady = true;
    calReadySince = t;
    setCalStatus('C’est bon. Fais 3 à 5 fa’arapu amples et réguliers.');
  }
  if (calReadySince === null) calReadySince = t;
  if (t - calReadySince < CAL_VALID_MS) return; // P1-03 : fenêtre stable insuffisante (10 frames → 400ms)

  // Envoyer au counter seulement des frames valides de la session courante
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
        // médiane invalide → on recommence proprement
        calPhase = 'failed';
        setCalStatus('Mouvements trop irréguliers. Recommence plus lentement et plus amplement.', true);
        const failTok = calSessionToken;
        setTimeout(() => { if (failTok === calSessionToken) enterFunCalibration(true); }, 1200);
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
        startFunCountdown();
      }, 600);
    } else if (calTimeoutElapsed(t, calStart) && n < 3) {
      calPhase = 'failed';
      setCalStatus('Aucun mouvement détecté. Répète les fa’arapu plus amples.', true);
      const failToken = calSessionToken;
      setTimeout(() => {
        if (failToken !== calSessionToken) return;
        calPhase = 'learning';
        counter.reset();
        calStart = performance.now(); // P0-1 : même horloge que le tick
        calValidFrames = 0;
        calReady = false;
        calReadySince = null;
        stillSince = null;
        calStillFrames = 0;
        calCenter = null;
        funLightSampleCounter = 0;
        lastLightSample = -Infinity;
        funLowLightSince = null;
        funFullBodyOkStreak = 0;
        funFullBodyMissStreak = 0;
        funFullBodyOkSince = null;
        funFullBodyMissSince = null;
      }, 1500);
    }
  }
}

function startFunCountdown() {
  stopCalLoop();
  router.show('countdown', { transition: 'forward', replace: true });
  coreStartCountdown({ mode: 'fun', onGo: startFunRun, tokenRef: funCountdownTok });
}

/* ---------- Run Fun ---------- */

function startFunRun() {
  router.show('run', { transition: 'forward', replace: true });
  attachVideoToStage();
  fun.points = 0;
  fun.displayPoints = 0;
  fun.startAt = Date.now();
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
  fun.prevLm = null;
  fun.prevT = null;      // P1.C : repart de zéro (pas de dt abusif au 1er tick)
  fun.lastMovementT = 0; // P1.C bis : reset du gate entre deux runs
  fun.lastMoveSlot = -1; // P1.C bis : reset du créneau (état module partagé)
  magic.resetSmooth();   // lissage effort remis à zéro (pas de densité héritée d'un run précédent)
  fun.typeActiveUntil = {}; // P1-1 : fenêtre de types actifs remise à neuf
  funSmooth = null;       // P2-4 : filtres OneEuro neufs par run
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
  // P2-3 : watchdog de fin de run — le timer ne doit PAS dépendre des frames
  // vidéo (si le flux se fige, la session se termine quand même).
  startWatchdog({
    startAt: () => fun.startAt,
    duration: () => fun.duration,
    isRunning: () => funRunning,
    onFinish: () => finishFun(),
    ref: funWatchdogRef
  });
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
  const boost = currentBoost(fun.totalCumul);
  const boostMult = boost?.mult ?? 1;

  const points = Math.round((base + riff) * cadMult * varMult * challMult * boostMult);
  return { points, base, riff, cadMult, varMult, challMult, boostMult, isCombine };
}

function tickFun(t) {
  const fps = funFps(t);
  const res = detect(t);
  const lm = res?.landmarks;
  setLastLandmarks(lm);
  setSharedLm(lm);
  if (lm && !res.cached) {
    const funRequired = [0, 11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28];
    if (funRequired.some((i) => !lm[i] || !Number.isFinite(lm[i].x) || !Number.isFinite(lm[i].y))) {
      fun.prevLm = null;
      fun.prevT = null;
    } else {
      // P2-4 : détection sur landmarks lissés (bruit de pose atténué)
      const slm = smoothForDetection(lm, t);
      const sig = buildSignal(slm, res.worldLandmarks, currentVisibleView());
      // P1-06 : garde visibilité minimale en run sans bloquer timer/paintRec
      if (sig && sig.visMin >= 0.35) {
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

        // P1-1 : fenêtre glissante 500 ms des types encore actifs (activeTypes était mort)
        const nowActive = Date.now();
        for (const ty of types) fun.typeActiveUntil[ty] = nowActive + 500;
        fun.activeTypes = new Set(Object.keys(fun.typeActiveUntil).filter((k) => fun.typeActiveUntil[k] >= nowActive));

        // P0-5 : surface magique réessayée tant que la vidéo n'a pas de dimensions
        if (video.videoWidth > 0 && !magic.hasTransform) updateMagicSurface();

        // P1.C bis : gate d'événements par CRÉNEAU de temps de trajectoire (150 ms),
        // indépendant de la grille de frames. L'ancien seuil `t - lastMovementT > 150`
        // était quantifié par la frame : à 15 fps l'écart réel entre événements
        // passait à ~200 ms (vs ~150 ms à 60 fps) → score dépendant du FPS (prouvé
        // par tests/test-fun-fps-e2e.py : écart 15,2 % avant correction).
        if (types.size > 0 && Math.floor(t / 150) > fun.lastMoveSlot) {
          fun.lastMoveSlot = Math.floor(t / 150);
          fun.lastMovementT = t;
          // P1.C bis : les fenêtres de score (cadence 3 s, riff, défi) doivent être
          // chronométrées sur le DÉBUT du créneau, pas sur le timestamp de frame :
          // la frame tombe à 133 ms (15 fps) vs 33 ms (60 fps) dans le même créneau
          // → cadMult/riff variaient avec le FPS. `now` = Date.now() recentré sur le
          // début du créneau : mêmes horloges pour les 3 FPS, même époque Date.now.
          const slotStart = fun.lastMoveSlot * 150;
          const now = Date.now() - (t - slotStart);
          const score = scoreEvent(types, now);
          fun.points += score.points;

          // P0 §7 : progression du défi actif (condition mesurable)
          advanceChallenge(types, now);

          // Mode Magique : spawn depuis le JOINT LE PLUS RAPIDE (P1-3).
          // Effort = vitesse max du joint (u/s, 0.5..3 → 0..1) — cohérent avec la
          // densité des signatures magiques : mouvement violent → plus d'emojis.
          let anchorIdx = 23;
          let best = 0;
          for (const [i, v] of speeds) if (v > best) { best = v; anchorIdx = i; }
          const anchor = lm[anchorIdx] || lm[23];
          const effortRaw = Math.min(1, Math.max(0, (best - 0.5) / 2.5));
          // Lissage temporel ADAPTATIF (magic.smooth, même règle que les signatures
          // magiques) : un geste irrégulier fait osciller `best` d'une frame à
          // l'autre — l'effort lissé évite que la densité du spawn de score clignote.
          const effort = magic.smooth('effort', effortRaw);
          // countForIntensity : entrée 1..5 → 3..5 emojis (6..8 en Fun boosté) —
          // un geste léger reste visible, un geste violent double presque.
          magic.trigger(anchor, 1 + Math.round(effort * 4));

          // Dizaine Fun : +10 bonus (CDC §6.10) — célébration proportionnelle à
          // l'effort de l'événement (explosion 50..100 % du count, ×2 en Fun).
          const prevTens = Math.floor((fun.points - score.points) / 100);
          const nowTens = Math.floor(fun.points / 100);
          if (nowTens > prevTens) {
            fun.points += 10;
            magic.explosionAtNormalized(anchor, 12, effort);
            triggerHaptic([20, 40, 20]);
            earcon('dizaine');
            showToast('🎉 +10 dizaine !', 2500);
          }

          // Défi surprise aléatoire (≥1 par session, CDC FN-04)
          maybeSpawnChallenge(now);
        }

        // Accélération → traînée d'effets supplémentaires (P1-1 : désormais fonctionnel)
        if (sig.deg !== undefined && sig.deg <= 35 && fun.activeTypes.size >= 2) {
          magic.trigger(lm[23], 3);
        }
      }
    }
  }

  drawOverlay();

  // Squelette néon géré par paintRec() pendant le run
  // Affichage points Fun (compteur animé)
  fun.displayPoints += Math.ceil((fun.points - fun.displayPoints) * 0.15);
  const scoreEl = $('#run-score');
  if (scoreEl) {
    scoreEl.textContent = String(Math.floor(fun.displayPoints));
    $('#run-label') ? ($('#run-label').textContent = 'PTS FUN') : null;
  }

  // Timer
  const remain = Math.max(0, fun.duration - (Date.now() - fun.startAt));
  const timer = $('#run-timer');
  timer.textContent = (remain / 1000).toFixed(1) + 's';
  timer.classList.toggle('warning', remain < 5000 && remain >= 3000);
  timer.classList.toggle('danger', remain < 3000);

  paintRec({ landmarks: lm, count: Math.floor(fun.displayPoints), startAt: fun.startAt, duration: fun.duration, fps, label: 'PTS FUN' });

  if (remain <= 0) finishFun();
}

function maybeSpawnChallenge(now) {
  if (fun.activeChallenge && now < fun.challengeUntil && fun.activeChallenge.state === 'active') return;
  // P1.C : garantir ≥1 défi par session ; machine d'état P0 §7.
  const elapsed = now - fun.startAt;
  const force = fun.challengeCount === 0 && elapsed > 2000;
  if (!force && Math.random() > 0.03) return; // suivants : probabilistes
  const pick = CHALLENGES[Math.floor(Math.random() * CHALLENGES.length)];
  fun.activeChallenge = {
    ...pick,
    progress: 0,
    state: 'active',     // pending → active → succeeded | failed | expired
    startAt: now
  };
  fun.challengeUntil = now + 8000;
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
    fun.points += 50; // bonus réel de réussite (≠ "défi encore affiché")
    triggerHaptic([30, 50, 30]);
    earcon('tada');
    showToast(`🎯 Défi réussi : +50 !`, 2500);
    return true;
  }
  return false;
}

function finishFun({ interrupted = false } = {}) {
  // P1.D : finalisation unique et idempotente. Toutes les sources (timer, Stop,
  // Back, erreur) convergent ici — une seule sauvegarde / vidéo / navigation.
  if (funFinishing) return funFinishPromise;
  funFinishing = true;
  funRunning = false;
  resetLiveCombo();
  setVisibilityActive(false);
  setPwaSessionActive(false);
  stopFunLoop();
  funFinishPromise = (async () => {
    const blob = await stopRec();
    if (interrupted) {
      magic.setEnabled(false);
      closeCamera();
      showToast('Session interrompue. Aucun score n’a été enregistré.');
      router.show('home', { transition: 'back' });
      return;
    }
    magic.setEnabled(false);
    earcon('fin');
    // ID commun vidéo + session (replay vidéo dans l'Historique)
    const sessionId = String(Date.now());

    // Persistance vidéo IndexedDB (5 dernières, auto-suppression — VI-04)
    if (blob) {
      try {
        await saveVideo(sessionId, blob, { mode: 'fun' });
        await trimVideos(5);
      } catch { showToast('Replay non sauvegardé, score conservé. Le stockage vidéo est indisponible.'); }
    }

  // P0 §7 : le bonus +50 est déjà attribué dans advanceChallenge (state → succeeded).
  // On persiste le VRAI nombre de défis réussis ; jamais un bonus de fin de session.
  const challengeWon = fun.activeChallenge?.state === 'succeeded';
  const total = fun.points;
  const newCumul = fun.totalCumul + total;
  set(KEYS_FUN_TOTAL, newCumul);
  fun.totalCumul = newCumul;

  const rec = getRecord('fun', metricKeyOf({ mode: 'fun', duration: fun.duration }));
  const isRecord = total > 0 && total > rec;
  const result = {
    id: sessionId,
    mode: 'fun',
    score: total,
    metric: 'fun',
    count: total,
    recordBreak: isRecord,
    duration: fun.duration,
    date: new Date().toISOString(),
    metricKey: metricKeyOf({ mode: 'fun', duration: fun.duration }),
    audioIncluded: false,
    blob
  };
  fun.result = result;

  $('#result-score').textContent = '0';
  animateScore(total);
  renderArcadeRank(result);
  renderCoach({ ...result, recordBreak: isRecord });
  $('#result-label').textContent = 'points Fun';
  $('#result-record').classList.toggle('hidden', !isRecord);
  $('#result-cadence').textContent = `${newCumul} pts cumulés`;
  $('#result-regularite').textContent = `Boost : ×${currentBoost(newCumul)?.mult ?? 1}`;
  $('#result-mode').textContent = 'Fun · Danse libre';
  $('#result-tempo').textContent = `${Math.round(fun.duration / 1000)}s`;
  $('#result-audio').textContent = fun.audioIncluded ? 'Inclus' : 'Vidéo seule';

  const wrap = $('#result-replay');
  if (blob) {
    const v = $('#replay-video');
    // P0 5.4 : révoquer l'ancienne Object URL avant d'en créer une nouvelle
    if (fun.lastReplayUrl) URL.revokeObjectURL(fun.lastReplayUrl);
    fun.lastReplayUrl = URL.createObjectURL(blob);
    v.src = fun.lastReplayUrl;
    v.loop = getSettings().loopVideo !== false;
    wrap.classList.remove('hidden');
    $('#result-replay-empty')?.classList.add('hidden');
  } else {
    wrap.classList.add('hidden');
    $('#result-replay-empty')?.classList.remove('hidden');
  }

  // P0 5.4 : fermer la caméra AVANT d'afficher Résultat (zéro track actif hors run)
  closeCamera();
  magic.setEnabled(false);

  saveSession({
    id: sessionId,
    mode: 'fun',
    score: total,
    pointsFun: total,
    challengesWon: challengeWon ? 1 : 0,
    cadence: 0,
    regularity: 0,
    duration: fun.duration,
    date: result.date,
    recordBreak: isRecord,
    audioIncluded: result.audioIncluded
  });

  router.show('result', { transition: 'forward', replace: true });
  })();
  return funFinishPromise;
}

const KEYS_FUN_TOTAL = KEYS.funTotal || 'fun_total_points';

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

function initFun() {
  const guarded = (fn) => (...a) => {
    if (state.get().selectedMode !== 'fun') return;
    fn(...a);
  };

  fun.duration = 30000;
  $('#fun-back')?.addEventListener('click', guarded(() => router.back()));
  $('#fun-cta')?.addEventListener('click', guarded(async (event) => {
    const launchButton = event.currentTarget;
    if (launching) return;
    launchButton.disabled = true;
    launchButton.setAttribute('aria-busy', 'true');
    // P0-3 : calibration absente OU invalide pour la caméra courante → calibrer
    const cal = getCalibrationForCamera(getCameraState());
    if (needsRecalibration(cal, getCameraState())) {
      if (cal) showToast('Caméra changée — recalibration nécessaire.');
      enterFunCalibration();
      return;
    }
    // Départ direct : on ouvre quand même caméra + modèle avant le countdown
    launching = true;
    const errMsg = await startCamera();
    launching = false;
    if (errMsg) { launchButton.disabled = false; launchButton.removeAttribute('aria-busy'); }
    if (errMsg) {
      showToast(errMsg);
      return;
    }
    startFunCountdown();
  }));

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
      stopFunLoop();
      void stopRec().catch(() => {});
      magic.setEnabled(false);
      closeCamera();
      showToast('Caméra changée — recalibration nécessaire.');
      enterFunCalibration(true);
    } else if (router.current === 'calibration') {
      closeCamera();
      enterFunCalibration(true);
    }
  }

  // Boutons partagés
  $('#cal-retry')?.addEventListener('click', guarded(() => {
    closeCamera();
    enterFunCalibration(true); // remplace l'écran courant : pile bornée
  }));
  $('#cal-skip')?.addEventListener('click', guarded(() => {
    // P0-3 : skip autorisé seulement si la calib est valide pour la caméra courante
    const cal = getCalibrationForCamera(getCameraState());
    if (cal && !needsRecalibration(cal, getCameraState())) {
      stopCalLoop();
      startFunCountdown();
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
    if (state.get().selectedMode !== 'fun') return;
    stopCalLoop();
    setVisibilityActive(false);
    closeCamera();
  });
  router.onBack('countdown', () => {
    if (state.get().selectedMode !== 'fun') return;
    setVisibilityActive(false);
    closeCamera();
  });
  router.onBack('run', () => {
    if (state.get().selectedMode !== 'fun') return;
    stopFunLoop();
    setVisibilityActive(false);
    void stopRec().catch(() => {}); // enregistrement en cours → abandonné
    magic.setEnabled(false);
    closeCamera();
  });
  router.onBack('result', () => {
    if (state.get().selectedMode !== 'fun') return;
    magic.setEnabled(false);
    closeCamera();
    releaseFunReplay(); // P0 §10 : révoquer l'Object URL du replay à la fermeture
  });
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
  $('#share-card')?.addEventListener('click', guarded(async () => {
    if (!fun.result) return;
    try {
      const res = await shareCard(fun.result);
      if (res?.ok) updateSession(fun.result.id, { shared: true });
      else showToast('Partage annulé ou indisponible.');
    } catch { showToast('Impossible de préparer la carte de partage.'); }
  }));
  $('#share-vs')?.addEventListener('click', guarded(async () => {
    if (!fun.result) return;
    try {
      const res = await shareVsChallenge(fun.result);
      if (res.method === 'clipboard') {
        showToast('Lien de défi copié ! Envoie-le à tes amis ⚔️');
      } else if (res.ok) {
        showToast('Défi partagé avec succès ! 🔥');
      }
    } catch { showToast('Impossible de générer le lien de défi.'); }
  }));
  $('#share-video')?.addEventListener('click', guarded(async () => {
    if (!fun.result) return;
    try {
      const res = await shareVideo(fun.result.blob);
      if (res?.ok) updateSession(fun.result.id, { shared: true });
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

export { initFun, renderFunConfig };
