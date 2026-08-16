/* ============================================================
   ORI-CHALLENGE — CHALLENGE (Feature 2)
   Flux : Config → Calibration → Countdown → Run → Résultat
   Source : ROADMAP Feature 2, skill on-device-pose-counting.
   ============================================================ */

import { router } from './router.js';
import { state } from './state.js';
import { getRecord, getCalibrationForCamera, saveCalibration, saveSession, updateSession, saveVideo, trimVideos, metricKeyOf, getSettings } from './storage.js';
import {
  video, overlay, closeCamera, cameraError,
  startRec, paintRec, stopRec, setLastLandmarks, drawSkeleton, getCameraState, applyMirror, applyCameraFit
} from './video.js';
import { open as openCamera, flip as nextCamera, withBusy } from './camera-controller.js';
import {
  counter, speedProfiles, tempos, loadModel, detect, buildSignal
} from './modes.js';
import { magic } from './magic.js';
import { shareCard, shareVideo } from './share.js';
import { calibrationFromCounter, needsRecalibration, calTimeoutElapsed, summarizeCalibrationCycles } from './calibration.js';
import { showToast } from './toast.js';
import { setVisibilityActive, isVisibilityPaused } from './visibility-pause.js';
import { openModal, closeModal } from './modal.js';
import { setPwaSessionActive } from './pwa.js';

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

const checks = { pose: false, angle: false, frame: false, light: false, still: false };
const checkEls = {};

/* ---------- Helpers DOM ---------- */

const $ = (s) => document.querySelector(s);

function setStatus(msg, isErr = false) {
  const el = $('#cal-status');
  if (!el) return;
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
  session.fpsWindow.push(t);
  if (session.fpsWindow.length > 45) session.fpsWindow.shift();
  return session.fpsWindow.length < 8
    ? 0
    : (session.fpsWindow.length - 1) * 1000 / (session.fpsWindow.at(-1) - session.fpsWindow[0]);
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
let calRaf = null;
let calVfc = null;
let calStart = 0;
let calSessionToken = 0; // P0.B : ignore callbacks d'une session précédente
let calValidFrames = 0;  // P0.C : fenêtre de frames valides
let calReady = false;     // précondition : pose stable avant les mouvements
const CAL_REQUIRED_VALID = 10;
let launching = false; // anti double-trigger du départ direct
let runRunning = false;   // P1.D : la boucle run tourne
let runFinishing = false; // P1.D : finalisation en cours / faite
let runFinishPromise = null;
let countdownToken = 0;   // P0 5.2 : annulation du countdown (Back pendant 3/2/1/GO)
let watchdog = null;      // P2-3 : watchdog de fin de run (Date.now, indépendant des frames)

document.addEventListener('ori-visibility-resumed', (event) => {
  const delta = Math.max(0, Number(event.detail?.delta) || 0);
  if (!runRunning) {
    if (calibrationPhase === 'learning') {
      calStart += delta;
      startCalLoop();
    } else if (router.current === 'countdown') {
      countdownToken++;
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
    countdownToken++;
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

function enterCalibration(replace = false) {
  // Réinitialisation complète (P0.B)
  stopCalLoop();
  calRaf = calVfc = null;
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
  const host = $('#cal-video-host');
  if (!host) return;
  host.innerHTML = '';
  video.className = 'cam-video';
  host.appendChild(video);
  host.appendChild(overlay);
  applyCameraFit();
}

/** Affiche la caméra live sur le stage du run (prévisualisation pendant la session). */
function attachVideoToStage() {
  const stage = $('#run-stage');
  if (!stage) return;
  video.className = 'cam-video';
  stage.appendChild(video);
  stage.appendChild(overlay);
  applyCameraFit();
  applyMirror(); // P0-4 : la classe miroir suit le conteneur
}

function startCalLoop() {
  const use = 'requestVideoFrameCallback' in HTMLVideoElement.prototype;
  const step = (t) => {
    tickCalibration(t);
    if (calibrationPhase === 'learning' || calibrationPhase === 'done') {
      if (use) calVfc = video.requestVideoFrameCallback(step);
      else calRaf = requestAnimationFrame(step);
    }
  };
  if (use) calVfc = video.requestVideoFrameCallback(step);
  else calRaf = requestAnimationFrame(step);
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
  if (calVfc && video.cancelVideoFrameCallback) video.cancelVideoFrameCallback(calVfc);
  if (calRaf) cancelAnimationFrame(calRaf);
  if (pendingOverlayRaf) cancelAnimationFrame(pendingOverlayRaf);
  calVfc = calRaf = pendingOverlayRaf = null;
}

function renderChecks() {
  for (const k of Object.keys(checks)) {
    const el = document.querySelector(`[data-check="${k}"]`);
    if (el) el.classList.toggle('ok', checks[k]);
  }
}

function drawOverlay() {
  const lm = window.__lastLm;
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
  // Box en coordonnées CSS (la vidéo est en object-fit:cover → alignée au conteneur)
  drawSkeleton(ctx, lm, {
    sourceWidth: video.videoWidth,
    sourceHeight: video.videoHeight,
    width: r.width,
    height: r.height,
    fit: getCameraState().fit || 'cover',
    mirrored: false // le miroir front est déjà appliqué via CSS scaleX sur la vidéo + le canvas
  }, { isCalibrating: calibrationPhase === 'learning' || calibrationPhase === 'done' });
}

function tickCalibration(t) {
  getFps(t);
  const res = detect(t);
  const lm = res?.landmarks;
  window.__lastLm = lm;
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

  const sig = buildSignal(lm, res.worldLandmarks);
  if (!sig) {
    calValidFrames = 0;
    calReady = false;
    scheduleOverlayDraw();
    return;
  }
  const { signalA, signalB, visMin, visAvg, inFrame, deg } = sig;

  checks.pose = visMin > 0.5;
  checks.angle = deg <= 35;
  checks.frame = inFrame;
  checks.light = true;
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
  if (!(checks.pose && checks.frame && checks.angle)) {
    calValidFrames = 0;
    calReady = false;
    calStillFrames = 0;
    calCenter = null;
    setStatus(!checks.pose ? 'Améliore la lumière et garde tout le corps visible.'
      : !checks.frame ? 'Recule un peu pour garder pieds et épaules dans le cadre.'
        : 'Place-toi davantage face à la caméra.');
    scheduleOverlayDraw();
    return;
  }
  if (!calReady) {
    if (!checks.still) {
      setStatus('Reste immobile un instant pour stabiliser la calibration.');
      calValidFrames = 0;
      scheduleOverlayDraw();
      return;
    }
    calReady = true;
    setStatus('C’est bon. Fais 3 à 5 fa’arapu amples et réguliers.');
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
  const nums = ['3', '2', '1'];
  let i = 0;
  const el = $('#countdown-num');
  el.classList.remove('count-go');
  // P0 5.2 : countdown annulable — un Back/retour pendant 3/2/1/GO ne doit
  // JAMAIS lancer Run. Chaque tick vérifie le token + l'écran + le mode.
  const token = ++countdownToken;
  const alive = () =>
    token === countdownToken &&
    state.get().selectedMode === 'challenge' &&
    router.current === 'countdown';
  const tick = () => {
    if (!alive()) return;
    if (i < nums.length) {
      el.textContent = nums[i];
      el.classList.remove('count-pop');
      void el.offsetWidth;
      el.classList.add('count-pop');
      i++;
      setTimeout(tick, 800);
    } else {
      el.textContent = 'GO!';
      el.classList.add('count-go');
      setTimeout(() => { if (alive()) startRun(); }, 500);
    }
  };
  tick();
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
  watchdog = setInterval(() => {
    if (runRunning && !isVisibilityPaused() && Date.now() - session.startAt >= session.duration) finishRun();
  }, 250);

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
  setVisibilityActive(true);
  startRunLoop();
}

/** Ancre les émojis magiques sur la même surface (transform) que la vidéo du run-stage. */
function updateMagicSurface() {
  const stage = $('#run-stage');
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

function setupMagicLive() {
  const btn = $('#magic-live');
  if (!btn) return;
  btn.classList.remove('hidden');
  btn.setAttribute('aria-checked', String(session.magic));

  // Canvas magique sur le stage du run
  let canvas = $('#magic-canvas');
  if (!canvas) {
    canvas = document.createElement('canvas');
    canvas.id = 'magic-canvas';
    const stage = $('#run-stage');
    if (stage) stage.appendChild(canvas);
  }
  magic.attach(canvas);
  applyMirror(); // P0-4 : le canvas magique hérite du miroir front
}

function startRunLoop() {
  const use = 'requestVideoFrameCallback' in HTMLVideoElement.prototype;
  const step = (t) => {
    if (!runRunning || isVisibilityPaused()) return; // fin coupée ou pause arrière-plan
    tickRun(t);
    if (!runRunning) return;          // fin lancée pendant le tick → stop NET
    if (use) session.vfc = video.requestVideoFrameCallback(step);
    else session.raf = requestAnimationFrame(step);
  };
  if (use) session.vfc = video.requestVideoFrameCallback(step);
  else session.raf = requestAnimationFrame(step);
}

function stopRunLoop() {
  if (session.vfc && video.cancelVideoFrameCallback) video.cancelVideoFrameCallback(session.vfc);
  if (session.raf) cancelAnimationFrame(session.raf);
  if (watchdog) { clearInterval(watchdog); watchdog = null; }
  session.vfc = session.raf = null;
}

function tickRun(t) {
  const fps = getFps(t);
  const res = detect(t);
  const lm = res?.landmarks;
  setLastLandmarks(lm);
  let hit = false;
  let p2p = 0;
  if (lm) {
    const sig = buildSignal(lm, res.worldLandmarks);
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

  // Mode Magique : giclée d'émojis à chaque roulement de hanches
  if (magic.enabled && lm && hit) {
    const intensity = Math.min(5, Math.max(1, Math.round(p2p / (counter.calAmp || 0.05))));
    magic.trigger(lm[23], intensity);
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
    if (window.__lastLm) {
      const score = tempos[session.tempo].metric === 'peak' ? Math.round(m.peak * 10) / 10 : m.count;
      const rec0 = getRecord('challenge', runKey);
      const finalIntensity = rec0 > 0 ? Math.min(1, score / rec0) : 1;
      magic.explosionAtNormalized(window.__lastLm[23], 20, finalIntensity);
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

  $('#result-score').textContent = r.metric === 'peak' ? r.score.toFixed(1) : String(r.score);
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
  $('#share-card')?.addEventListener('click', guarded(async () => {
    if (!session.result) return;
    try {
      const res = await shareCard(session.result);
      if (res?.ok) updateSession(session.result.id, { shared: true });
      else showToast('Partage annulé ou indisponible. Tu peux télécharger la carte depuis ton navigateur.');
    } catch { showToast('Impossible de préparer la carte de partage.'); }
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
