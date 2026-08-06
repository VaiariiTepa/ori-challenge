/* ============================================================
   ORI-CHALLENGE — RYTHMÉ (Feature 3)
   Source : ROADMAP Feature 3, PLAN-REFONTE §6.6
   Config Rythmé : sélection piste (3 par défaut + import),
   sélection passages (startTime/endTime), mapping cadence→BPM
   en live pendant le run (le danseur devient DJ).
   ============================================================ */

import { router } from './router.js';
import { state } from './state.js';
import { getRecord, getCalibration, saveCalibration, saveSession, updateSession, get, set, saveVideo, trimVideos } from './storage.js';
import {
  video, overlay, openCamera, closeCamera, nextCamera, cameraError,
  startRec, paintRec, stopRec, setLastLandmarks
} from './video.js';
import {
  counter, speedProfiles, tempos, loadModel, detect, buildSignal
} from './modes.js';
import { magic } from './magic.js';
import { shareCard, shareVideo } from './share.js';
import {
  ensureCtx, TRACKS, playTrack, stopPlayback, fadeOut, setRate,
  cadenceToRate, rateToBpm, importUserTrack, earcon
} from './audio.js';
import { showToast } from './toast.js';

/* ---------- État Rythmé ---------- */

const rythme = {
  trackId: 'pahu',
  loopStart: 0,
  loopEnd: 0,
  useLoop: false,
  userTrack: null,
  lastRate: 1,
  lastCadence: 0,
  rateEl: null,
  bpmEl: null,
  waveEl: null,
  raf: null
};

const $ = (s) => document.querySelector(s);

/* ---------- Config Rythmé ---------- */

function renderRythmeConfig() {
  const rec = getRecord('rythme');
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
let calRaf = null;
let calVfc = null;
let calStart = 0;
let launching = false; // anti double-trigger du départ direct

function enterRythmeCalibration(replace = false) {
  router.show('calibration', { transition: 'forward', replace });
  calPhase = 'learning';
  counter.reset();
  counter.speed = 'standard';
  setCalStatus('Préparation…');

  startCamera().then(() => {
    if (calPhase !== 'failed') {
      setCalStatus('Fais 3 fa’arapu naturels. On s’occupe du reste.');
      calStart = Date.now();
      startCalLoop();
    }
  });
}

/** Ouvre caméra + modèle. Retourne null si OK, sinon le message d'erreur. */
async function startCamera() {
  try {
    await openCamera({ facing: 'environment' });
    attachVideo();
    await loadModel((msg) => setCalStatus(msg));
    return null;
  } catch (e) {
    const err = cameraError(e);
    setCalStatus(`${err.title} — ${err.text}`, true);
    calPhase = 'failed';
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

function setCalStatus(msg, isErr = false) {
  const el = $('#cal-status');
  if (!el) return;
  el.textContent = msg;
  el.style.color = isErr ? 'var(--primary)' : 'var(--text-muted)';
}

function startCalLoop() {
  const use = 'requestVideoFrameCallback' in HTMLVideoElement.prototype;
  const step = (t) => {
    tickCal(t);
    if (calPhase === 'learning' || calPhase === 'done') {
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
  const keys = ['pose', 'angle', 'frame', 'light', 'still'];
  for (const k of keys) {
    const el = document.querySelector(`[data-check="${k}"]`);
    if (el) el.classList.toggle('ok', false);
  }
}

function tickCal(t) {
  const res = detect(t);
  const lm = res?.landmarks;
  window.__lastLm = lm;
  if (!lm) return;

  const sig = buildSignal(lm, res.worldLandmarks);
  counter.push(t, sig.signalA, sig.signalB, sig.visAvg, true);

  if (calPhase === 'learning') {
    const n = counter.cycles.length;
    const el = $('#cal-progress');
    if (el) el.textContent = `${Math.min(n, 3)}/3`;
    if (n >= 3) {
      calPhase = 'done';
      const amps = counter.cycles.map((c) => c.amp).sort((a, b) => a - b);
      counter.setCalibration(amps[1]);
      saveCalibration({ calAmp: counter.calAmp });
      setCalStatus('Calibration réussie ! Lancement…');
      setTimeout(() => {
        stopCalLoop();
        startRythmeCountdown();
      }, 600);
    } else if (t - calStart > 12000 && n < 2) {
      calPhase = 'failed';
      setCalStatus('Aucun mouvement détecté. Répète les fa’arapu plus amples.', true);
      setTimeout(() => {
        calPhase = 'learning';
        counter.reset();
        calStart = Date.now();
      }, 1500);
    }
  }
}

function startRythmeCountdown() {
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
      setTimeout(startRythmeRun, 500);
    }
  };
  tick();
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

  const cal = getCalibration();
  if (cal?.calAmp) counter.setCalibration(cal.calAmp);

  // Lancer la musique
  ensureCtx();
  const start = rythme.useLoop ? rythme.loopStart : 0;
  const end = rythme.useLoop ? rythme.loopEnd : 0;
  const trackId = rythme.trackId === 'user' ? 'user' : rythme.trackId;
  playTrack(trackId, { start, end, rate: 1 });
  earcon('go');

  // Mode Magique : activable en Rythmé (défaut ON, bouton live visible)
  setupMagicLive();
  magic.setEnabled(rythme.magic);
  magic.setFunBoost(false);

  // Éléments BPM
  rythme.rateEl = $('#run-bpm');
  if (rythme.rateEl) {
    rythme.rateEl.textContent = `${TRACKS[trackId]?.bpm || 100} BPM`;
    rythme.rateEl.classList.remove('hidden');
  }
  const wave = $('#run-wave');
  if (wave) wave.classList.remove('hidden');

  startRythmeLoop();
}

function startRythmeLoop() {
  const use = 'requestVideoFrameCallback' in HTMLVideoElement.prototype;
  const step = (t) => {
    tickRythme(t);
    if (use) rythme.vfc = video.requestVideoFrameCallback(step);
    else rythme.raf = requestAnimationFrame(step);
  };
  if (use) rythme.vfc = video.requestVideoFrameCallback(step);
  else rythme.raf = requestAnimationFrame(step);
}

function stopRythmeLoop() {
  if (rythme.vfc && video.cancelVideoFrameCallback) video.cancelVideoFrameCallback(rythme.vfc);
  if (rythme.raf) cancelAnimationFrame(rythme.raf);
  rythme.vfc = rythme.raf = null;
}

function liveCadence() {
  const cycles = counter.cycles;
  if (cycles.length < 2) return 0;
  const last = cycles.slice(-3).map((c) => c.iv).filter(Boolean);
  if (!last.length) return 0;
  const avgIv = last.reduce((s, x) => s + x, 0) / last.length;
  return 1000 / avgIv; // tours/s
}

function tickRythme(t) {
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

  // Score
  const count = counter.count;
  $('#run-score').textContent = String(count);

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

  // Mapping cadence → BPM live (le danseur est DJ)
  const cad = liveCadence();
  if (cad > 0) {
    const rate = cadenceToRate(cad);
    setRate(rate, { smooth: 0.2 });
    rythme.lastRate = rate;
    rythme.lastCadence = cad;
    if (rythme.rateEl) {
      const baseBpm = TRACKS[rythme.trackId]?.bpm || 100;
      rythme.rateEl.textContent = `${rateToBpm(baseBpm, rate)} BPM · ${rate.toFixed(2)}×`;
    }
  }

  paintRec({ landmarks: lm, count, startAt: rythme.startAt, duration: rythme.duration, fps: 60 });

  if (remain <= 0) finishRythme();
}

/* ---------- Fin / Résultat ---------- */

function setupMagicLive() {
  const btn = $('#magic-live');
  if (!btn) return;
  btn.classList.remove('hidden');
  btn.setAttribute('aria-checked', String(rythme.magic));

  let canvas = $('#magic-canvas');
  if (!canvas) {
    canvas = document.createElement('canvas');
    canvas.id = 'magic-canvas';
    const stage = $('#run-stage');
    if (stage) stage.appendChild(canvas);
  }
  magic.attach(canvas);
}

async function finishRythme() {
  stopRythmeLoop();
  const m = counter.metrics(Date.now());
  const blob = await stopRec();
  fadeOut(1.5);
  earcon('fin');
  // ID commun vidéo + session (replay vidéo dans l'Historique)
  const sessionId = String(Date.now());

  // Persistance vidéo IndexedDB (5 dernières, auto-suppression — VI-04)
  if (blob) {
    try {
      await saveVideo(sessionId, blob, { mode: 'rythme' });
      await trimVideos(5);
    } catch { /* IndexedDB indisponible */ }
  }

  // Mode Magique : explosion finale + désactivation
  if (magic.enabled && window.__lastLm) {
    magic.explosionAtNormalized(window.__lastLm[23], 20);
    setTimeout(() => magic.setEnabled(false), 800);
  }
  $('#magic-live')?.classList.add('hidden');

  const rec = getRecord('rythme');
  const isRecord = m.count > rec;
  const result = {
    id: sessionId,
    mode: 'rythme',
    score: m.count,
    metric: 'count',
    count: m.count,
    peak: m.peak,
    avg: m.avg,
    reg: m.reg,
    duration: rythme.duration,
    date: new Date().toISOString(),
    track: rythme.trackId,
    blob
  };
  rythme.result = result;

  $('#result-score').textContent = String(m.count);
  $('#result-label').textContent = 'fa’arapu';
  $('#result-record').classList.toggle('hidden', !isRecord);
  $('#result-cadence').textContent = `${m.avg.toFixed(1)} tours/s`;
  $('#result-regularite').textContent = `Régularité : ${Math.round(m.reg * 100)}%`;
  $('#result-mode').textContent = `Rythmé · ${TRACKS[rythme.trackId]?.label ?? 'Musique'}`;
  $('#result-tempo').textContent = `${Math.round(rythme.duration / 1000)}s`;

  const wrap = $('#result-replay');
  if (blob) {
    const v = $('#replay-video');
    v.src = URL.createObjectURL(blob);
    wrap.classList.remove('hidden');
  } else {
    wrap.classList.add('hidden');
  }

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
    recordBreak: isRecord
  });

  router.show('result', { transition: 'forward', replace: true });
}

/* ---------- Actions ---------- */

async function onRythmeLancer() {
  if (launching) return;
  if (!getCalibration()) {
    enterRythmeCalibration();
    return;
  }
  // Départ direct : on ouvre quand même caméra + modèle avant le countdown
  launching = true;
  const errMsg = await startCamera();
  launching = false;
  if (errMsg) {
    showToast(errMsg);
    return;
  }
  startRythmeCountdown();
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
    try {
      const track = await importUserTrack(file);
      if (track) {
        rythme.userTrack = track;
        rythme.trackId = 'user';
        renderTrackPills();
        renderLoopControls();
        earcon('ok');
      }
    } catch {
      earcon('error');
      const el = $('#rythme-file-msg');
      if (el) el.textContent = 'Fichier audio non lisible.';
    }
  }));

  // Boutons partagés (calibration / run / résultat) — mêmes IDs que Challenge
  $('#cal-retry')?.addEventListener('click', guarded(() => {
    closeCamera();
    enterRythmeCalibration(true); // remplace l'écran courant : pile bornée
  }));
  $('#cal-skip')?.addEventListener('click', guarded(() => {
    if (getCalibration()) {
      stopCalLoop();
      startRythmeCountdown();
    } else {
      setCalStatus('Calibration requise au premier lancement.', true);
    }
  }));
  $('#cal-flip')?.addEventListener('click', guarded(() => nextCamera()));
  $('#cal-back')?.addEventListener('click', guarded(() => {
    stopCalLoop();
    closeCamera();
    router.back();
  }));
  // Nettoyage quand on quitte le flux par back (bouton matériel / geste)
  router.onBack('calibration', () => {
    if (state.get().selectedMode !== 'rythme') return;
    stopCalLoop();
    closeCamera();
  });
  router.onBack('countdown', () => {
    if (state.get().selectedMode !== 'rythme') return;
    closeCamera();
  });
  router.onBack('run', () => {
    if (state.get().selectedMode !== 'rythme') return;
    stopRythmeLoop();
    void stopRec().catch(() => {}); // enregistrement en cours → abandonné
    closeCamera();
    stopPlayback();
  });
  router.onBack('result', () => {
    if (state.get().selectedMode !== 'rythme') return;
    closeCamera();
    stopPlayback();
  });
  $('#run-stop')?.addEventListener('click', guarded(() => {
    stopRythmeLoop();
    finishRythme();
  }));
  $('#run-flip')?.addEventListener('click', guarded(() => nextCamera()));
  $('#magic-live')?.addEventListener('click', guarded(() => {
    rythme.magic = !rythme.magic;
    magic.setEnabled(rythme.magic);
    $('#magic-live').setAttribute('aria-checked', String(rythme.magic));
  }));
  $('#result-home')?.addEventListener('click', guarded(() => {
    closeCamera();
    stopPlayback();
    router.show('home', { transition: 'back' });
  }));
  $('#share-card')?.addEventListener('click', guarded(async () => {
    if (!rythme.result) return;
    const res = await shareCard(rythme.result);
    if (res?.ok) updateSession(rythme.result.id, { shared: true });
  }));
  $('#share-video')?.addEventListener('click', guarded(async () => {
    if (!rythme.result) return;
    const res = await shareVideo();
    if (res?.ok) updateSession(rythme.result.id, { shared: true });
  }));
  $('#replay-play')?.addEventListener('click', guarded(() => {
    const v = $('#replay-video');
    if (!v.src) return;
    if (v.paused) v.play();
    else v.pause();
  }));
}

export { initRythme, renderRythmeConfig, rythme, stopPlayback };
