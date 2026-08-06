/* ============================================================
   ORI-CHALLENGE — CHALLENGE (Feature 2)
   Flux : Config → Calibration → Countdown → Run → Résultat
   Source : ROADMAP Feature 2, skill on-device-pose-counting.
   ============================================================ */

import { router } from './router.js';
import { state } from './state.js';
import { getRecord, getCalibration, saveCalibration, saveSession, updateSession, saveVideo, trimVideos } from './storage.js';
import {
  video, overlay, openCamera, closeCamera, nextCamera, cameraError,
  startRec, paintRec, stopRec, setLastLandmarks
} from './video.js';
import {
  counter, speedProfiles, tempos, loadModel, detect, buildSignal
} from './modes.js';
import { magic } from './magic.js';
import { shareCard, shareVideo } from './share.js';
import { showToast } from './toast.js';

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
  calibrationOk: false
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
  const rec = getRecord('challenge');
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
let launching = false; // anti double-trigger du départ direct

function enterCalibration(replace = false) {
  router.show('calibration', { transition: 'forward', replace });
  calibrationPhase = 'learning';
  counter.reset();
  counter.speed = session.speed;
  for (const k of Object.keys(checks)) checks[k] = false;
  renderChecks();
  setStatus('Préparation…');

  startCameraAndModel().then(() => {
    if (calibrationPhase !== 'failed') {
      setStatus('Fais 3 fa’arapu naturels. On s’occupe du reste.');
      calStart = Date.now();
      startCalLoop();
    }
  });
}

/** Ouvre caméra + modèle. Retourne null si OK, sinon le message d'erreur. */
async function startCameraAndModel() {
  try {
    await openCamera({ facing: 'environment' });
    attachVideo();
    await loadModel((msg) => setStatus(msg));
    setStatus('Fais 3 fa’arapu naturels. On s’occupe du reste.');
    return null;
  } catch (e) {
    const err = cameraError(e);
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
}

/** Affiche la caméra live sur le stage du run (prévisualisation pendant la session). */
function attachVideoToStage() {
  const stage = $('#run-stage');
  if (!stage) return;
  video.className = 'cam-video';
  stage.appendChild(video);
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

function stopCalLoop() {
  if (calVfc && video.cancelVideoFrameCallback) video.cancelVideoFrameCallback(calVfc);
  if (calRaf) cancelAnimationFrame(calRaf);
  calVfc = calRaf = null;
}

function renderChecks() {
  for (const k of Object.keys(checks)) {
    const el = document.querySelector(`[data-check="${k}"]`);
    if (el) el.classList.toggle('ok', checks[k]);
  }
}

function drawOverlay() {
  const lm = window.__lastLm;
  if (!lm || !overlay) return;
  const host = overlay.parentElement;
  if (!host) return;
  const r = host.getBoundingClientRect();
  const d = Math.min(devicePixelRatio || 1, 2);
  overlay.width = r.width * d;
  overlay.height = r.height * d;
  const ctx = overlay.getContext('2d');
  const w = r.width, h = r.height;
  ctx.setTransform(d, 0, 0, d, 0, 0);
  ctx.clearRect(0, 0, w, h);
  const P = (i) => ({ x: lm[i].x * w, y: lm[i].y * h });
  const a = P(11), b = P(12), c = P(23), e = P(24), k = P(25), l = P(26);
  ctx.strokeStyle = 'rgba(0,163,255,.55)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y);
  ctx.moveTo((a.x + b.x) / 2, (a.y + b.y) / 2); ctx.lineTo((c.x + e.x) / 2, (c.y + e.y) / 2);
  ctx.moveTo(c.x, c.y); ctx.lineTo(k.x, k.y);
  ctx.moveTo(e.x, e.y); ctx.lineTo(l.x, l.y);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,90,5,.8)';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(c.x, c.y); ctx.lineTo(e.x, e.y);
  ctx.stroke();
}

function tickCalibration(t) {
  getFps(t);
  const res = detect(t);
  const lm = res?.landmarks;
  window.__lastLm = lm;
  if (!lm) {
    requestAnimationFrame(drawOverlay);
    return;
  }

  const sig = buildSignal(lm, res.worldLandmarks);
  const { signalA, signalB, visMin, visAvg, inFrame, deg } = sig;

  checks.pose = visMin > 0.5;
  checks.angle = deg <= 35;
  checks.frame = inFrame;
  checks.light = true;
  renderChecks();

  counter.push(t, signalA, signalB, visAvg, true);

  if (calibrationPhase === 'learning') {
    const n = counter.cycles.length;
    $('#cal-progress').textContent = `${Math.min(n, 3)}/3`;
    if (n >= 3) {
      calibrationPhase = 'done';
      const amps = counter.cycles.map((c) => c.amp);
      amps.sort((a, b) => a - b);
      counter.setCalibration(amps[1]); // médiane de 3
      saveCalibration({ calAmp: counter.calAmp });
      session.calibrationOk = true;
      setStatus('Calibration réussie ! Lancement…');
      setTimeout(() => {
        stopCalLoop();
        startCountdown();
      }, 600);
    } else if (t - calStart > 12000 && n < 2) {
      calibrationPhase = 'failed';
      setStatus('Aucun mouvement détecté. Répète les fa’arapu plus amples.', true);
      setTimeout(() => {
        calibrationPhase = 'learning';
        counter.reset();
        calStart = Date.now();
        setStatus('Fais 3 fa’arapu naturels. On s’occupe du reste.');
      }, 1500);
    }
  }
  requestAnimationFrame(drawOverlay);
}

/* ---------- Countdown ---------- */

function startCountdown() {
  stopCalLoop();
  router.show('countdown', { transition: 'forward', replace: true });
  const nums = ['3', '2', '1'];
  let i = 0;
  const el = $('#countdown-num');
  el.classList.remove('count-go');
  const tick = () => {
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
      setTimeout(startRun, 500);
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

  const cal = getCalibration();
  if (cal?.calAmp) counter.setCalibration(cal.calAmp);

  // Mode Magique : activable en Challenge (défaut OFF, bouton live visible)
  setupMagicLive();
  magic.setEnabled(session.magic);
  magic.setFunBoost(false);

  startRec();
  startRunLoop();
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
}

function startRunLoop() {
  const use = 'requestVideoFrameCallback' in HTMLVideoElement.prototype;
  const step = (t) => {
    tickRun(t);
    if (use) session.vfc = video.requestVideoFrameCallback(step);
    else session.raf = requestAnimationFrame(step);
  };
  if (use) session.vfc = video.requestVideoFrameCallback(step);
  else session.raf = requestAnimationFrame(step);
}

function stopRunLoop() {
  if (session.vfc && video.cancelVideoFrameCallback) video.cancelVideoFrameCallback(session.vfc);
  if (session.raf) cancelAnimationFrame(session.raf);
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
    const out = counter.push(t, sig.signalA, sig.signalB, sig.visAvg, false);
    hit = out.hit;
    p2p = out.p2p;
  }

  const count = counter.count;
  $('#run-score').textContent = String(count);

  // Mode Magique : spawn sur roulement depuis les hanches (intensité cadence)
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

async function finishRun() {
  stopRunLoop();
  const m = counter.metrics(Date.now());
  const blob = await stopRec();
  // ID commun vidéo + session (replay vidéo dans l'Historique)
  const sessionId = String(Date.now());

  // Persistance vidéo IndexedDB (5 dernières, auto-suppression — VI-04)
  if (blob) {
    try {
      await saveVideo(sessionId, blob, { mode: 'challenge' });
      await trimVideos(5);
    } catch { /* IndexedDB indisponible */ }
  }

  // Mode Magique : explosion finale + désactivation
  if (magic.enabled && window.__lastLm) {
    magic.explosionAtNormalized(window.__lastLm[23], 20);
    setTimeout(() => magic.setEnabled(false), 800);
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
    blob
  };
  showResult();
}

function showResult() {
  const r = session.result;
  const rec = getRecord('challenge');
  const isRecord = r.score > rec;

  $('#result-score').textContent = r.metric === 'peak' ? r.score.toFixed(1) : String(r.score);
  $('#result-label').textContent = r.metric === 'peak' ? 'tours/s (max)' : 'fa’arapu';
  $('#result-record').classList.toggle('hidden', !isRecord);
  $('#result-cadence').textContent = `${r.avg.toFixed(1)} tours/s`;
  $('#result-regularite').textContent = `Régularité : ${Math.round(r.reg * 100)}%`;
  $('#result-mode').textContent = `Ori Challenge · ${tempos[r.tempo].label} · ${speedProfiles[r.speed]?.label ?? 'Standard'}`;
  $('#result-tempo').textContent = `${Math.round(r.duration / 1000)}s`;

  const wrap = $('#result-replay');
  if (r.blob) {
    const v = $('#replay-video');
    v.src = URL.createObjectURL(r.blob);
    wrap.classList.remove('hidden');
  } else {
    wrap.classList.add('hidden');
  }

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
    recordBreak: isRecord
  });

  router.show('result', { transition: 'forward', replace: true });
}

/* ---------- Actions ---------- */

function onLancer() {
  if (getCalibration()) {
    // Déjà calibré → proposer le choix (CDC §3.4 : Départ direct / Re-calibrer)
    openLaunchSheet();
  } else {
    enterCalibration();
  }
}

function openLaunchSheet() {
  $('#sheet-overlay').classList.add('open');
  $('#launch-sheet').classList.add('open');
}

function closeLaunchSheet() {
  $('#sheet-overlay').classList.remove('open');
  $('#launch-sheet').classList.remove('open');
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

function onFlipCamera() {
  nextCamera();
}

function onRetry() {
  closeCamera();
  enterCalibration(true); // remplace l'écran courant (pas de doublon dans la pile)
}

function onGoHome() {
  closeCamera();
  stopRunLoop();
  router.show('home', { transition: 'back' });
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
  $('#launch-direct')?.addEventListener('click', guarded(async () => {
    if (launching) return;
    launching = true;
    closeLaunchSheet();
    // Déjà calibré : on ouvre quand même caméra + modèle avant le départ direct
    const errMsg = await startCameraAndModel();
    launching = false;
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
    if (getCalibration()) {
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
    closeCamera();
  });
  router.onBack('countdown', () => {
    if (state.get().selectedMode !== 'challenge') return;
    closeCamera();
  });
  router.onBack('run', () => {
    if (state.get().selectedMode !== 'challenge') return;
    stopRunLoop();
    void stopRec().catch(() => {}); // enregistrement en cours → abandonné
    closeCamera();
  });
  router.onBack('result', () => {
    if (state.get().selectedMode !== 'challenge') return;
    closeCamera();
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
    const res = await shareCard(session.result);
    if (res?.ok) updateSession(session.result.id, { shared: true });
  }));
  $('#share-video')?.addEventListener('click', guarded(async () => {
    if (!session.result) return;
    const res = await shareVideo();
    if (res?.ok) updateSession(session.result.id, { shared: true });
  }));
}

export { initChallenge, renderConfig };
