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
import { calibrationFromCounter, needsRecalibration, calTimeoutElapsed, summarizeCalibrationCycles } from './calibration.js';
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

/* ---------- État de session ---------- */

const session = {
  tempo: 'sprint',
  duration: 15000,
  speed: 'standard',
  magic: false,
  startAt: 0,
  raf: null,
  vfc: null,
  fpsWindow: [],
  result: null,
  calibrationOk: false,
  lastReplayUrl: null // P0 5.4 : Object URL replay (révoquée au remplacement/fermeture)
};

const checks = { pose: false, angle: false, frame: false, light: false, still: false, size: false };
// P1-4 : hauteur minimale du corps en pixels source. En dessous, après
// redimensionnement vers l'entrée 224×224 du détecteur MediaPipe, la
// `visibility` s'effondre et l'amplitude de calibration devient inexploitable.
const MIN_BODY_PX = 260;
const checkEls = {};
let lastGuidanceMsg = null;
let lastGuidanceAt = 0;
let lightSampleCounter = 0;
let lightLowStreak = 0; // ÉTAPE 5 : compteur frames consécutives basse lumière
let fullBodyOkStreak = 0; // pour tolérance temporelle sur fullBodyFramed
let fullBodyMissStreak = 0;

/* ---------- Helpers DOM ---------- */

const $ = (s) => document.querySelector(s);

function setStatus(msg, isErr = false) {
  const el = $('#cal-status');
  if (!el) return;
  // P2.2 — Hystérésis 600 ms sur les messages de guidage pour éviter le
  // clignotement quand la pose hésite à la limite du cadre. Les messages
  // d'erreur (isErreur) sont affichés immédiatement.
  const now = performance.now();
  if (!isErr && lastGuidanceMsg === msg && now - lastGuidanceAt < 600) return;
  if (!isErr && lastGuidanceMsg !== msg) {
    // Premier affichage d'un nouveau message : on note le timestamp
    lastGuidanceMsg = msg;
    lastGuidanceAt = now;
  }
  el.textContent = msg;
  el.style.color = isErr ? 'var(--primary)' : 'var(--text-muted)';
  $('#cal-retry')?.classList.toggle('hidden', !isErr);
}

function updateCalSkip() {
  const button = $('#cal-skip');
  if (!button) return;
  const valid = Boolean(getCalibrationForCamera(getCameraState())
    && !needsRecalibration(getCalibrationForCamera(getCameraState()), getCameraState()));
  button.disabled = !valid;
  button.setAttribute('aria-disabled', String(!valid));
  button.classList.toggle('hidden', !valid);
}

function getFps(t) {
  return fpsFrom(session.fpsWindow, t);
}

/* ---------- Configuration ---------- */

function renderConfig() {
  const launchButton = $('#config-cta');
  if (launchButton) { launchButton.disabled = false; launchButton.removeAttribute('aria-busy'); }
  // §9.1 : le record affiché est celui de la CONFIG COURANTE (tempo + durée +
  // vitesse + métrique) — jamais le max de configs incompatibles.
  const key = metricKeyOf({
    mode: 'challenge',
    tempo: session.tempo,
    duration: session.duration,
    speed: session.speed,
    metric: tempos[session.tempo].metric
  });
  const rec = getRecord('challenge', key);
  $('#config-record').textContent = rec > 0 ? `Record : ${rec}` : 'Pas encore de record';
  renderTempoPills();
  renderDurationPills();
  renderSpeedPills();
  renderMagicToggle();
}

function renderTempoPills() {
  const wrap = $('#config-tempo');
  if (!wrap) return;
  wrap.innerHTML = '';
  for (const id of Object.keys(tempos)) {
    const t = tempos[id];
    const b = document.createElement('button');
    b.className = 'pill' + (session.tempo === id ? ' selected' : '');
    b.textContent = t.label;
    b.dataset.value = id;
    b.addEventListener('click', () => {
      session.tempo = id;
      session.duration = t.dur;
      renderTempoPills();
      renderDurationPills();
    });
    wrap.appendChild(b);
  }
}

function renderDurationPills() {
  const wrap = $('#config-duration');
  if (!wrap) return;
  wrap.innerHTML = '';
  const values = [15, 30, 60];
  for (const d of values) {
    const b = document.createElement('button');
    b.className = 'pill' + (session.duration === d * 1000 ? ' selected' : '');
    b.textContent = `${d}s`;
    b.dataset.value = d;
    b.addEventListener('click', () => {
      session.duration = d * 1000;
      renderDurationPills();
    });
    wrap.appendChild(b);
  }
}

function renderSpeedPills() {
  const wrap = $('#config-speed');
  if (!wrap) return;
  wrap.innerHTML = '';
  for (const id of Object.keys(speedProfiles)) {
    const p = speedProfiles[id];
    const b = document.createElement('button');
    b.className = 'pill' + (session.speed === id ? ' selected' : '');
    b.textContent = p.label;
    b.dataset.value = id;
    b.addEventListener('click', () => {
      session.speed = id;
      renderSpeedPills();
    });
    wrap.appendChild(b);
  }
}

function renderMagicToggle() {
  const t = $('#config-magic');
  if (!t) return;
  t.setAttribute('aria-checked', String(session.magic));
}

/* ---------- Calibration ---------- */

let calibrationPhase = null; // null | 'learning' | 'done' | 'failed'
const calHandles = { vfc: null, raf: null }; // handles rVFC/RAF (session-core)
let calStart = 0;
let calSessionToken = 0; // P0.B : ignore callbacks d'une session précédente
let calValidFrames = 0;  // P0.C : fenêtre de frames valides
let calReady = false;     // précondition : pose stable avant les mouvements
const CAL_REQUIRED_VALID = 10;
let launching = false; // anti double-trigger du départ direct
let runRunning = false;   // P1.D : la boucle run tourne
let runFinishing = false; // P1.D : finalisation en cours / faite
let runFinishPromise = null;
const countdownTok = { value: 0 }; // P0 5.2 : annulation du countdown (session-core)
const watchdogRef = { id: null };  // P2-3 : watchdog de fin de run (session-core)

document.addEventListener('ori-visibility-resumed', (event) => {
  const delta = Math.max(0, Number(event.detail?.delta) || 0);
  if (!runRunning) {
    if (calibrationPhase === 'learning') {
      calStart += delta;
      startCalLoop();
    } else if (router.current === 'countdown') {
      countdownTok.value++;
      startCountdown();
    }
    return;
  }
  session.startAt += delta;
  startRunLoop();
});
document.addEventListener('ori-visibility-abort', () => {
  if (runRunning) finishRun({ interrupted: true });
  else if (calibrationPhase === 'learning' || router.current === 'countdown') {
    stopCalLoop();
    countdownTok.value++;
    setVisibilityActive(false);
    closeCamera();
    router.show('home', { transition: 'back', replace: true });
    showToast('Session interrompue. Aucun score n’a été enregistré.');
  }
});
document.addEventListener('ori-analysis-error', () => {
  if (runRunning) {
    finishRun({ interrupted: true });
    return;
  }
  if (calibrationPhase) {
    stopCalLoop();
    calibrationPhase = 'failed';
    setStatus('Analyse momentanément indisponible. Réessaie.', true);
  }
});
let calCenter = null;     // P2-1 : centre du corps (check « still »)
let calStillFrames = 0;   // P2-1 : frames consécutives stables
let handsUpFrames = 0;    // Hands-free launch (mains levées)

function enterCalibration(replace = false) {
  // Réinitialisation complète (P0.B)
  stopCalLoop();
  calHandles.vfc = calHandles.raf = null;
  calStart = 0;
  calSessionToken++;
  const token = calSessionToken;

  router.show('calibration', { transition: 'forward', replace });
  setVisibilityActive(true);
  calibrationPhase = 'learning';
  counter.reset();
  counter.speed = 'standard'; // P2-6 : calibration robuste (profil neutre, comme Fun/Rythmé)
  for (const k of Object.keys(checks)) checks[k] = false;
  calCenter = null;
  calStillFrames = 0;
  calReady = false;
  lightLowStreak = 0;
  fullBodyOkStreak = 0;
  fullBodyMissStreak = 0;
  lightSampleCounter = 0;
  $('#light-warning')?.classList.add('hidden');
  renderChecks();
  setStatus('Préparation…');
  updateCalSkip();

  startCameraAndModel().then((errMsg) => {
    if (token !== calSessionToken) return;        // session périmée
    if (calibrationPhase === 'failed') return;    // erreur déjà affichée
    if (errMsg) { setStatus(errMsg, true); return; }
    updateCalSkip();
    setStatus('Fais 3 fa’arapu naturels. On s’occupe du reste.');
    calStart = performance.now(); // P0-1 : même horloge que le tick caméra (rVFC)
    startCalLoop();
  });
}

/** Ouvre caméra + modèle. Retourne null si OK, sinon le message d'erreur. */
async function startCameraAndModel() {
  try {
    // Reprendre la caméra validée pendant la calibration (frontale ou arrière)
    // au lieu de réimposer la caméra arrière au départ direct.
    await openCamera();
    attachVideo();
    await loadModel((msg) => setStatus(msg));
    setStatus('Fais 3 fa’arapu naturels. On s’occupe du reste.');
    return null;
  } catch (e) {
    const err = cameraError(e);
    setVisibilityActive(false);
    closeCamera();
    setStatus(`${err.title} — ${err.text}`, true);
    calibrationPhase = 'failed';
    return `${err.title} — ${err.text}`;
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
  // Échelle DPR appliquée au contexte : on dessine en coords CSS (logiques),
  // le canvas physique (r.width*dpr) reste aligné avec la vidéo en object-fit:cover.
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

  // Silhouette fantôme néon (Mode Ghost calé sur le record personnel)
  if (runRunning && session) {
    const elapsedSec = (Date.now() - session.startAt) / 1000;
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

function tickCalibration(t) {
  getFps(t);
  const res = detect(t);
  const lm = res?.landmarks;
  setSharedLm(lm);
  if (!lm) {
    if (calibrationPhase !== 'learning') { scheduleOverlayDraw(); return; }
    calValidFrames = 0; // pose perdue → re-arme la fenêtre
    calReady = false;
    calStillFrames = 0;
    calCenter = null;
    setStatus('Recule un peu pour voir tout ton corps.');
    scheduleOverlayDraw();
    return;
  }

  // P0-1 : le cadrage se juge dans ce que l'utilisateur VOIT
  // (currentVisibleView), pas dans la frame brute envoyée à MediaPipe.
  const sig = buildSignal(lm, res.worldLandmarks, currentVisibleView());
  if (!sig) {
    calValidFrames = 0;
    calReady = false;
    scheduleOverlayDraw();
    return;
  }
  const { signalA, signalB, visMin, visAvg, inFrame, fullBodyFramed, deg } = sig;

  checks.pose = visMin > 0.5;
  checks.angle = deg <= 35;
  checks.frame = inFrame;
  // P1.1 — Contrôle de lumière réel : échantillonnage à 2 Hz (tous les 500 ms)
  // via un compteur décrémenté à chaque tick caméra (~30 Hz). Si la vidéo
  // n'est pas prête, le dernier état est conservé.
  // ÉTAPE 5 : si la luminance reste basse pendant plus de 2 secondes
  // (lightLowStreak > 120 frames à ~60fps = 2s), on bloque la progression
  // de la calibration pour éviter d'enregistrer une matrice de pose corrompue.
  lightSampleCounter--;
  if (lightSampleCounter <= 0) {
    lightSampleCounter = 60; // ~500 ms à 120 fps théoriques
    // P0-1 : mesurer la lumière sur la zone visible uniquement. En mode
    // cover, une partie du cadre mesuré est rognée et invisible : un mur
    // sombre hors écran faisait échouer le test alors que le sujet était bien
    // éclairé.
    const lightInfo = estimateLightLevel(currentVisibleView());
    if (lightInfo) {
      // mean < 35/255 : sous-exposition sévère. clipped > 0.3 : contre-jour.
      checks.light = lightInfo.mean >= 35 && lightInfo.clipped < 0.35;
      if (!checks.light) {
        lightLowStreak++;
      } else {
        lightLowStreak = Math.max(0, lightLowStreak - 2); // récupération progressive
      }
    }
  }
  // P1.2 — Cadrage complet avec tolérance temporelle : on exige fullBodyFramed
  // sur au moins 7 frames parmi les 10 dernières pour autoriser les micro-
  // mouvements. On utilise un streak reset à zéro après 3 misses consécutives.
  if (fullBodyFramed) {
    fullBodyOkStreak++;
    fullBodyMissStreak = 0;
  } else {
    fullBodyMissStreak++;
    if (fullBodyMissStreak >= 3) fullBodyOkStreak = 0;
  }
  const bodyFramedStable = fullBodyOkStreak >= 7;
  // P2-1 : « still » = cadre stable (pas de secousse caméra) — centre du corps
  // sans saut brusque. Pure indication UI : ne bloque jamais la calibration.
  const sc = lm[11] && lm[12] && lm[23] && lm[24]
    ? {
        x: (lm[11].x + lm[12].x + lm[23].x + lm[24].x) / 4,
        y: (lm[11].y + lm[12].y + lm[23].y + lm[24].y) / 4
      }
    : null;
  if (sc) {
    if (calCenter) {
      const jump = Math.hypot(sc.x - calCenter.x, sc.y - calCenter.y);
      calStillFrames = jump < 0.04 ? calStillFrames + 1 : 0;
    }
    calCenter = sc;
  }
  checks.still = calStillFrames >= 15; // ~0,6 s de cadre stable
  renderChecks();

  // Précondition stricte : la pose doit être visible, dans le cadre, de face,
  // puis stable avant que les mouvements ne servent à apprendre l'amplitude.
  // Le cadrage complet (bodyFramedStable) est requis en calibration pour
  // garantir que les pieds sont visibles (évite les faux positifs calibration
  // avec les pieds coupés par le bas de l'écran).
  if (!(checks.pose && checks.frame && checks.angle)) {
    calValidFrames = 0;
    calReady = false;
    calStillFrames = 0;
    calCenter = null;
    handsUpFrames = 0;
    setStatus(!checks.pose ? 'Améliore la lumière et garde tout le corps visible.'
      : !checks.frame ? 'Recule un peu pour garder pieds et épaules dans le cadre.'
        : 'Place-toi davantage face à la caméra.');
    scheduleOverlayDraw();
    return;
  }
  // Le cadrage complet n'est PAS bloquant pour l'apprentissage, mais il est
  // signalé visuellement (le check lumière ne s'active qu'une fois le corps
  // entièrement dans le cadre pour éviter de confondre "corps coupé" et "sombre").
  if (!checks.light) {
    setStatus('Lumière insuffisante ou contre-jour. Éclaire mieux ton visage.');
    scheduleOverlayDraw();
    return;
  }
  // P1-4 : le sujet doit occuper assez de pixels. En dessous d'un certain
  // seuil, après redimensionnement vers l'entrée 224×224 du détecteur, la
  // `visibility` s'effondre et l'amplitude de calibration devient inexploitable.
  // C'est le message inverse de celui d'avant : il fallait reculer pour entrer
  // dans le cadre, il faut maintenant souvent se RAPPROCHER.
  checks.size = sig.bodyPx >= MIN_BODY_PX;
  if (!checks.size) {
    setStatus('Rapproche-toi : ton corps est trop petit dans l’image pour une calibration fiable.');
    scheduleOverlayDraw();
    return;
  }
  if (!bodyFramedStable) {
    // Tolérance : on ne bloque pas encore, on guide seulement.
    setStatus('Recule-toi un peu pour voir les pieds et la tête.');
  }

  // Hands-Free Launch : lever les deux mains au-dessus de la tête pour lancer directement
  const handsUp = lm[15] && lm[16] && lm[0] &&
    lm[15].y < lm[0].y && lm[16].y < lm[0].y &&
    (lm[15].visibility ?? 1) > 0.4 && (lm[16].visibility ?? 1) > 0.4;
  if (handsUp) {
    handsUpFrames++;
    if (handsUpFrames >= 20) { // ~0.8s de maintien
      handsUpFrames = 0;
      setStatus('🙌 Mains levées ! Lancement immédiat…');
      stopCalLoop();
      startCountdown();
      return;
    }
  } else {
    handsUpFrames = Math.max(0, handsUpFrames - 2);
  }

  if (!calReady) {
    if (!checks.still) {
      setStatus('Reste immobile ou lève les 2 mains 🙌 pour lancer.');
      calValidFrames = 0;
      scheduleOverlayDraw();
      return;
    }
    calReady = true;
    setStatus('Fais 3 fa’arapu amples ou lève les 2 mains 🙌 pour lancer.');
  }
  calValidFrames++;
  if (calValidFrames < CAL_REQUIRED_VALID) {
    scheduleOverlayDraw();
    return;
  }

  if (res.cached) {
    scheduleOverlayDraw();
    return;
  }
  if (calibrationPhase !== 'learning') {
    scheduleOverlayDraw();
    return;
  }
  counter.push(t, signalA, signalB, visAvg, true);

  if (calibrationPhase === 'learning') {
    const n = counter.cycles.length;
    // ÉTAPE 5 : bloquer la progression si la lumière est insuffisante
    // depuis plus de 2 secondes (lightLowStreak > 120 frames). On affiche
    // l'avertissement et on empêche l'incrémentation du compteur de cycles
    // pour ne pas enregistrer une matrice de pose corrompue.
    const warningEl = $('#light-warning');
    if (lightLowStreak > 120) {
      if (warningEl) warningEl.classList.remove('hidden');
      $('#cal-progress').textContent = `${Math.min(n, 5)}/5`;
      scheduleOverlayDraw();
      return;
    } else if (warningEl && !warningEl.classList.contains('hidden')) {
      warningEl.classList.add('hidden');
    }
    $('#cal-progress').textContent = `${Math.min(n, 5)}/5`;
    const shouldFinalize = n >= 5 || (n >= 3 && calTimeoutElapsed(t, calStart, 9000));
    if (shouldFinalize) {
      calibrationPhase = 'done';
      const summary = summarizeCalibrationCycles(counter.cycles);
      if (!summary.ok) {
        calibrationPhase = 'failed';
        setStatus('Mouvements trop irréguliers. Recommence plus lentement et plus amplement.', true);
        const failTok = calSessionToken;
        setTimeout(() => { if (failTok === calSessionToken) enterCalibration(true); }, 1200);
        scheduleOverlayDraw();
        return;
      }
      counter.setCalibration(summary.amplitude);
      // §6.2 : calibration versionnée schemaVersion 2 (cameraKey + quality).
      saveCalibration(calibrationFromCounter(counter, getCameraState(), summary));
      session.calibrationOk = true;
      state.set({ isCalibrated: true }); // P2-7 : état global synchronisé
      setStatus('Calibration réussie ! Lancement…');
      const okToken = calSessionToken;
      setTimeout(() => {
        if (okToken !== calSessionToken) return; // session périmée
        stopCalLoop();
        startCountdown();
      }, 600);
    } else if (calTimeoutElapsed(t, calStart) && n < 3) {
      calibrationPhase = 'failed';
      setStatus('Aucun mouvement détecté. Répète les fa’arapu plus amples.', true);
      const reToken = calSessionToken;
      setTimeout(() => {
        if (reToken !== calSessionToken) return;
        calibrationPhase = 'learning';
        counter.reset();
        calStart = performance.now(); // P0-1 : même horloge que le tick
        calValidFrames = 0;
        calReady = false;
        calStillFrames = 0;
        calCenter = null;
        setStatus('Fais 3 fa’arapu naturels. On s’occupe du reste.');
      }, 1500);
    }
  }
  scheduleOverlayDraw();
}

/* ---------- Countdown ---------- */

function startCountdown() {
  stopCalLoop();
  router.show('countdown', { transition: 'forward', replace: true });
  coreStartCountdown({ mode: 'challenge', onGo: startRun, tokenRef: countdownTok });
}

/* ---------- Run ---------- */

function startRun() {
  router.show('run', { transition: 'forward', replace: true });
  attachVideoToStage();
  const label = $('#run-label');
  if (label) label.textContent = "FA'ARAPU";
  counter.reset();
  counter.speed = session.speed;
  session.startAt = Date.now();
  session.fpsWindow = [];
  // P2-3 : watchdog de fin de run (le timer ne doit pas dépendre des frames)
  startWatchdog({
    startAt: () => session.startAt,
    duration: () => session.duration,
    isRunning: () => runRunning,
    onFinish: () => finishRun(),
    ref: watchdogRef
  });

  const cal = getCalibrationForCamera(getCameraState());
  if (cal?.calAmp) counter.setCalibration(cal.calAmp);

  // Mode Magique : activable en Challenge (défaut OFF, bouton live visible)
  setupMagicLive();
  magic.setEnabled(session.magic);
  magic.setFunBoost(false);
  updateMagicSurface();

  startRec();
  session.audioIncluded = false;
  runRunning = true;      // P1.D : cycle de vie boucle run
  setPwaSessionActive(true);
  runFinishing = false;
  resetLiveCombo();
  ghost.init('challenge', session.metricKey, session.duration);
  setVisibilityActive(true);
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
  coreStartRunLoop({ tick: tickRun, isRunning: () => runRunning, handles: session });
}

function stopRunLoop() {
  coreStopRunLoop(session, watchdogRef);
}

function tickRun(t) {
  const fps = getFps(t);
  const res = detect(t);
  const lm = res?.landmarks;
  setLastLandmarks(lm);
  let hit = false;
  let p2p = 0;
  if (lm) {
    const sig = buildSignal(lm, res.worldLandmarks, currentVisibleView());
    if (!sig) {
      drawOverlay();
      return;
    }
    const out = counter.push(t, sig.signalA, sig.signalB, sig.visAvg, false);
    hit = out.hit;
    p2p = out.p2p;

    // P0-5 : surface magique réessayée tant que la vidéo n'a pas de dimensions
    if (video.videoWidth > 0 && !magic.hasTransform) updateMagicSurface();

    // Déclencheurs gestuels magiques (hanches, mains, clap, poussière bras+jambes)
    if (magic.enabled) {
      magic.processLandmarks(lm);
    }
  }

  // Rendu du squelette néon live sur le stage
  drawOverlay();

  const count = counter.count;
  $('#run-score').textContent = String(count);
  const curElapsed = Math.max(1, (Date.now() - session.startAt) / 1000);
  updateLiveCombo({ count, cadence: count / curElapsed });

  // Mode Magique : giclée d'émojis à chaque roulement de hanches
  if (magic.enabled && lm && hit) {
    const intensity = Math.min(5, Math.max(1, Math.round(p2p / (counter.calAmp || 0.05))));
    magic.trigger(lm[23], intensity);
    triggerHaptic(5);
  }

  const elapsed = Date.now() - session.startAt;
  const remain = Math.max(0, session.duration - elapsed);
  const timer = $('#run-timer');
  timer.textContent = (remain / 1000).toFixed(1) + 's';
  timer.classList.toggle('warning', remain < 5000 && remain >= 3000);
  timer.classList.toggle('danger', remain < 3000);

  paintRec({ landmarks: lm, count, startAt: session.startAt, duration: session.duration, fps });

  if (remain <= 0) finishRun();
}

function finishRun({ interrupted = false } = {}) {
  // P1.D : finalisation unique et idempotente (timer, Stop, Back, erreur).
  if (runFinishing) return runFinishPromise;
  runFinishing = true;
  runRunning = false;
  resetLiveCombo();
  setVisibilityActive(false);
  setPwaSessionActive(false);
  stopRunLoop();
  runFinishPromise = (async () => {
    const m = counter.metrics(performance.now()); // P0-2 : même horloge que push() (rVFC)
    const blob = await stopRec();
    if (interrupted) {
      magic.setEnabled(false);
      closeCamera();
      showToast('Session interrompue. Aucun score n’a été enregistré.');
      router.show('home', { transition: 'back' });
      return;
    }
  // ID commun vidéo + session (replay vidéo dans l’Historique)
  const sessionId = String(Date.now());

  // Persistance vidéo IndexedDB (5 dernières, auto-suppression — VI-04)
  if (blob) {
    try {
      await saveVideo(sessionId, blob, { mode: 'challenge' });
      await trimVideos(5);
    } catch { showToast('Replay non sauvegardé, score conservé. Le stockage vidéo est indisponible.'); }
  }

  // Mode Magique : explosion finale + désactivation. Densité proportionnelle
  // à la performance vs record (cohérence globale de l'effort) : premier run
  // ou record battu → explosion max (intensity 1), sinon ratio score/record.
  // §9.1 : le record de référence est celui de la CLÉ du run en cours.
  const runKey = metricKeyOf({
    mode: 'challenge',
    tempo: session.tempo,
    duration: session.duration,
    speed: session.speed,
    metric: tempos[session.tempo].metric
  });
  if (magic.enabled) {
    const _lastLm = getSharedLm();
    if (_lastLm) {
      const score = tempos[session.tempo].metric === 'peak' ? Math.round(m.peak * 10) / 10 : m.count;
      const rec0 = getRecord('challenge', runKey);
      const finalIntensity = rec0 > 0 ? Math.min(1, score / rec0) : 1;
      magic.explosionAtNormalized(_lastLm[23], 20, finalIntensity);
      setTimeout(() => magic.setEnabled(false), 800);
    } else {
      magic.setEnabled(false);
    }
  }
  $('#magic-live')?.classList.add('hidden');

  session.result = {
    id: sessionId,
    mode: 'challenge',
    score: tempos[session.tempo].metric === 'peak' ? Math.round(m.peak * 10) / 10 : m.count,
    metric: tempos[session.tempo].metric,
    count: m.count,
    peak: m.peak,
    avg: m.avg,
    reg: m.reg,
    duration: session.duration,
    date: new Date().toISOString(),
    tempo: session.tempo,
    speed: session.speed,
    metricKey: runKey,
    audioIncluded: false,
    blob
  };
  showResult();
  })();
  return runFinishPromise;
}

function showResult() {
  const r = session.result;
  // §9.1 : comparaison DANS la clé du run (jamais 15 s vs 60 s, count vs peak).
  const rec = getRecord('challenge', r.metricKey);
  const isRecord = r.score > rec;

  $('#result-score').textContent = '0';
  animateScore(r.metric === 'peak' ? r.score : r.score, r.metric === 'peak');
  renderArcadeRank(r);
  renderCoach({ ...r, recordBreak: isRecord, reg: r.reg });

  $('#result-label').textContent = r.metric === 'peak' ? 'tours/s (max)' : 'fa’arapu';
  $('#result-record').classList.toggle('hidden', !isRecord);
  $('#result-cadence').textContent = `${r.avg.toFixed(1)} tours/s`;
  $('#result-regularite').textContent = `Régularité : ${Math.round(r.reg * 100)}%`;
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
    v.loop = getSettings().loopVideo !== false;
    wrap.classList.remove('hidden');
    $('#result-replay-empty')?.classList.add('hidden');
  } else {
    wrap.classList.add('hidden');
    $('#result-replay-empty')?.classList.remove('hidden');
  }

  // P0 5.4 : fermer la caméra AVANT d'afficher Résultat (zéro track hors run)
  closeCamera();

  // NB : r = session.result (id/count/peak déjà posés par finishRun) —
  // sessionId et m n'existent que dans le scope de finishRun.
  saveSession({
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
    recordBreak: isRecord,
    tempo: r.tempo,
    speed: r.speed,
    metric: r.metric,
    audioIncluded: r.audioIncluded
  });

  router.show('result', { transition: 'forward', replace: true });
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
  if (launchButton) { launchButton.disabled = false; launchButton.removeAttribute('aria-busy'); }
  closeModal($('#launch-sheet'));
}

function onBackFromCal() {
  stopCalLoop();
  closeCamera();
  router.back();
}

function onStopRun() {
  stopRunLoop();
  finishRun();
}

async function onFlipCamera() {
  try {
    await withBusy([$('#cal-flip'), $('#run-flip')], () => nextCamera());
  } catch (e) {
    const err = cameraError(e);
    if (router.current === 'calibration') {
      calibrationPhase = 'failed';
      stopCalLoop();
    }
    setStatus(`${err.title} — ${err.text}`, true);
    return;
  }

  // Une caméra différente invalide la calibration en cours et le compteur du
  // run. On redémarre proprement la calibration au lieu de scorer avec un
  // mouvement calibré sur une autre optique.
  if (router.current === 'run') {
    setVisibilityActive(false);
    stopRunLoop();
    void stopRec().catch(() => {});
    closeCamera();
    showToast('Caméra changée — recalibration nécessaire.');
    enterCalibration(true);
  } else if (router.current === 'calibration') {
    closeCamera();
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

/* ---------- Initialisation ---------- */

function initChallenge() {
  // Garde de mode : ces handlers ne s'exécutent que si le mode actif est Challenge
  const guarded = (fn) => (...a) => {
    if (state.get().selectedMode !== 'challenge') return;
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
  $('#launch-direct')?.addEventListener('click', guarded(async (event) => {
    const launchButton = event.currentTarget;
    if (launching) return;
    launchButton.disabled = true;
    launchButton.setAttribute('aria-busy', 'true');
    // P0-3 : garde défensive — si la caméra courante invalide la calib → recalibrer
    const calNow = getCalibrationForCamera(getCameraState());
    if (needsRecalibration(calNow, getCameraState())) {
      closeLaunchSheet();
      showToast('Caméra changée — recalibration nécessaire.');
      enterCalibration();
      return;
    }
    launching = true;
    closeLaunchSheet();
    // Déjà calibré : on ouvre quand même caméra + modèle avant le départ direct
    const errMsg = await startCameraAndModel();
    launching = false;
    launchButton.disabled = false;
    launchButton.removeAttribute('aria-busy');
    if (errMsg) {
      showToast(errMsg);
      return;
    }
    startCountdown();
  }));
  $('#launch-recal')?.addEventListener('click', guarded(() => {
    closeLaunchSheet();
    enterCalibration();
  }));
  $('#sheet-overlay')?.addEventListener('click', guarded(closeLaunchSheet));

  // Calibration
  $('#cal-retry')?.addEventListener('click', guarded(onRetry));
  $('#cal-skip')?.addEventListener('click', guarded(() => {
    // P0-3 : skip autorisé seulement si la calib est valide pour la caméra courante
    const cal = getCalibrationForCamera(getCameraState());
    if (cal && !needsRecalibration(cal, getCameraState())) {
      stopCalLoop();
      startCountdown();
    } else {
      setStatus('Calibration requise au premier lancement.', true);
    }
  }));
  $('#cal-flip')?.addEventListener('click', guarded(onFlipCamera));
  $('#cal-back')?.addEventListener('click', guarded(onBackFromCal));

  // Run
  $('#run-stop')?.addEventListener('click', guarded(onStopRun));
  $('#run-flip')?.addEventListener('click', guarded(onFlipCamera));
  $('#magic-live')?.addEventListener('click', guarded(() => {
    session.magic = !session.magic;
    magic.setEnabled(session.magic);
    $('#magic-live').setAttribute('aria-checked', String(session.magic));
  }));

  // Nettoyage quand on quitte le flux par back (bouton matériel / geste)
  router.onBack('calibration', () => {
    if (state.get().selectedMode !== 'challenge') return;
    stopCalLoop();
    setVisibilityActive(false);
    closeCamera();
  });
  router.onBack('config', closeLaunchSheet);
  router.onBack('countdown', () => {
    if (state.get().selectedMode !== 'challenge') return;
    setVisibilityActive(false);
    closeCamera();
  });
  router.onBack('run', () => {
    if (state.get().selectedMode !== 'challenge') return;
    stopRunLoop();
    setVisibilityActive(false);
    void stopRec().catch(() => {}); // enregistrement en cours → abandonné
    closeCamera();
  });
  router.onBack('result', () => {
    if (state.get().selectedMode !== 'challenge') return;
    closeCamera();
    releaseReplay(); // P0 §10 : révoquer l'Object URL du replay à la fermeture
  });

  // Résultat
  $('#result-retry')?.addEventListener('click', guarded(() => {
    closeCamera();
    enterCalibration(true); // remplace le résultat : la pile reste bornée
  }));
  $('#result-home')?.addEventListener('click', guarded(onGoHome));
  $('#replay-play')?.addEventListener('click', guarded(onReplayToggle));
  // Vitesse du ralenti Replay (Matrix Slow-Mo)
  document.querySelectorAll('#replay-speeds .speed-pill').forEach((btn) => {
    btn.addEventListener('click', () => {
      const speed = Number(btn.dataset.speed) || 1;
      const v = $('#replay-video');
      if (v) v.playbackRate = speed;
      document.querySelectorAll('#replay-speeds .speed-pill').forEach((p) => p.classList.toggle('is-active', p === btn));
    });
  });

  $('#share-card')?.addEventListener('click', guarded(async () => {
    if (!session.result) return;
    try {
      const res = await shareCard(session.result);
      if (res?.ok) updateSession(session.result.id, { shared: true });
      else showToast('Partage annulé ou indisponible. Tu peux télécharger la carte depuis ton navigateur.');
    } catch { showToast('Impossible de préparer la carte de partage.'); }
  }));
  $('#share-vs')?.addEventListener('click', guarded(async () => {
    if (!session.result) return;
    try {
      const res = await shareVsChallenge(session.result);
      if (res.method === 'clipboard') {
        showToast('Lien de défi copié ! Envoie-le à tes amis ⚔️');
      } else if (res.ok) {
        showToast('Défi partagé avec succès ! 🔥');
      }
    } catch { showToast('Impossible de générer le lien de défi.'); }
  }));
  $('#share-video')?.addEventListener('click', guarded(async () => {
    if (!session.result) return;
    try {
      const res = await shareVideo(session.result.blob);
      if (res?.ok) updateSession(session.result.id, { shared: true });
      else showToast('Aucun replay vidéo disponible à partager.');
    } catch { showToast('Impossible de partager ce replay vidéo.'); }
  }));

  // P1-5 : recalcule la surface magique quand le layout change (rotation, barre d'adresse)
  window.addEventListener('resize', guarded(() => {
    updateMagicSurface();
    magic.resize();
  }));
}

export { initChallenge, renderConfig };
