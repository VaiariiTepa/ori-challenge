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
  getCalibration, saveCalibration, saveSession, updateSession, getRecord,
  get, set, saveVideo, trimVideos
} from './storage.js';
import {
  video, overlay, openCamera, closeCamera, nextCamera, cameraError,
  startRec, paintRec, stopRec, setLastLandmarks
} from './video.js';
import { loadModel, detect, buildSignal, counter } from './modes.js';
import { magic } from './magic.js';
import { earcon } from './audio.js';
import { shareCard, shareVideo } from './share.js';
import { showToast } from './toast.js';

/* ---------- Types de mouvement (CDC §6.10) ---------- */

const MOVE_TYPES = {
  bassin:   { id: 'bassin', label: 'Fa’arapu',  base: 10 },
  tete:     { id: 'tete', label: 'Tête',        base: 12 },
  bras:     { id: 'bras', label: 'Bras',        base: 15 },
  combine:  { id: 'combine', label: 'Combinaison', base: 25 }
};

/* ---------- Défis surprises (CDC §5.3) ---------- */

const CHALLENGES = [
  { id: 'double', label: 'Double ta cadence !', mult: 2, type: 'difficile' },
  { id: 'plus5', label: 'Fais 5 de plus !', mult: 1.5, type: 'simple' },
  { id: 'bras', label: 'Bras en l’air !', mult: 1.5, type: 'simple' },
  { id: 'explosif', label: 'Tout en puissance !', mult: 2, type: 'difficile' },
  { id: 'combine', label: 'Mélange les mouvements !', mult: 1.5, type: 'simple' }
];

const BOOSTS = [
  { mult: 1.25, at: 500 },
  { mult: 1.5, at: 2000 },
  { mult: 2, at: 6000 }
];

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
  result: null,
  prevLm: null
};

const $ = (s) => document.querySelector(s);

/* ---------- Config Fun ---------- */

function renderFunConfig() {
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
let calRaf = null;
let calVfc = null;
let calStart = 0;
let launching = false; // anti double-trigger du départ direct

function enterFunCalibration(replace = false) {
  router.show('calibration', { transition: 'forward', replace });
  calPhase = 'learning';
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

// Réutilise le counter du mode Challenge pour la calibration (médiane 3 cycles)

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
        startFunCountdown();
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

function startFunCountdown() {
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
      setTimeout(startFunRun, 500);
    }
  };
  tick();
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
  fun.prevLm = null;

  // Mode Magique : non désactivable en Fun, toujours actif, 2× (CDC §13.2/§13.6)
  magic.setEnabled(true);
  magic.setFunBoost(true);

  // Attacher le canvas magique au stage du run
  let canvas = $('#magic-canvas');
  if (!canvas) {
    canvas = document.createElement('canvas');
    canvas.id = 'magic-canvas';
    const stage = $('#run-stage');
    if (stage) stage.appendChild(canvas);
  }
  magic.attach(canvas);

  startRec();
  startFunLoop();
  showToast('🎉 Danse libre ! Accumule des points Fun !', 2500);
  earcon('go');
}

function startFunLoop() {
  const use = 'requestVideoFrameCallback' in HTMLVideoElement.prototype;
  const step = (t) => {
    tickFun(t);
    if (use) fun.vfc = video.requestVideoFrameCallback(step);
    else fun.raf = requestAnimationFrame(step);
  };
  if (use) fun.vfc = video.requestVideoFrameCallback(step);
  else fun.raf = requestAnimationFrame(step);
}

function stopFunLoop() {
  if (fun.vfc && video.cancelVideoFrameCallback) video.cancelVideoFrameCallback(fun.vfc);
  if (fun.raf) cancelAnimationFrame(fun.raf);
  fun.vfc = fun.raf = null;
}

function funFps(t) {
  fun.fpsWindow.push(t);
  if (fun.fpsWindow.length > 45) fun.fpsWindow.shift();
  return fun.fpsWindow.length < 8
    ? 0
    : (fun.fpsWindow.length - 1) * 1000 / (fun.fpsWindow.at(-1) - fun.fpsWindow[0]);
}

/** Détection des types de mouvement par vélocité des landmarks (normalisée) */
function detectMoveTypes(lm, torso) {
  const types = new Set();
  if (!fun.prevLm || !torso) {
    fun.prevLm = lm;
    return types;
  }

  const vel = (i) => {
    const a = fun.prevLm[i], b = lm[i];
    return Math.hypot(b.x - a.x, b.y - a.y) / torso;
  };

  const vHip = vel(23) + vel(24);
  const vNose = vel(0);
  const vHands = vel(15) + vel(16) + vel(11) + vel(12);

  const HIP_TH = 0.05, NOSE_TH = 0.06, HAND_TH = 0.05;
  if (vHip > HIP_TH) types.add('bassin');
  if (vNose > NOSE_TH) types.add('tete');
  if (vHands > HAND_TH) types.add('bras');

  fun.prevLm = lm;
  return types;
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

  // Défi actif
  let challMult = 1;
  if (fun.activeChallenge && now < fun.challengeUntil) {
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
  if (lm) {
    const sig = buildSignal(lm, res.worldLandmarks);
    // torso approximatif pour normaliser les vélocités
    const torso = Math.hypot(
      (lm[11].x + lm[12].x) / 2 - (lm[23].x + lm[24].x) / 2,
      (lm[11].y + lm[12].y) / 2 - (lm[23].y + lm[24].y) / 2
    ) || 1e-3;
    const types = detectMoveTypes(lm, torso);

    if (types.size > 0 && t - fun.lastMovementT > 150) {
      fun.lastMovementT = t;
      const score = scoreEvent(types, Date.now());
      fun.points += score.points;

      // Mode Magique : spawn depuis les points du squelette (intensité = nb types)
      const intensity = types.size;
      const anchor = lm[types.has('bassin') ? 23 : types.has('tete') ? 0 : 15];
      magic.trigger(anchor, intensity);

      // Dizaine Fun : +10 bonus (CDC §6.10)
      const prevTens = Math.floor((fun.points - score.points) / 100);
      const nowTens = Math.floor(fun.points / 100);
      if (nowTens > prevTens) {
        fun.points += 10;
        magic.explosionAtNormalized(anchor, 12);
        earcon('dizaine');
        showToast('🎉 +10 dizaine !', 2500);
      }

      // Défi surprise aléatoire (≥1 par session, CDC FN-04)
      maybeSpawnChallenge();
    }

    // Accélération → traînée d'effets
    if (sig.deg !== undefined && sig.deg <= 35 && fun.activeTypes.size >= 2) {
      magic.trigger(lm[23], 3);
    }
  }

  // Affichage points Fun (compteur animé)
  fun.displayPoints += Math.ceil((fun.points - fun.displayPoints) * 0.15);
  const scoreEl = $('#run-score');
  if (scoreEl) {
    scoreEl.textContent = String(Math.floor(fun.displayPoints));
    $('#run-label') ? $('#run-label').textContent = 'PTS FUN' : null;
  }

  // Timer
  const remain = Math.max(0, fun.duration - (Date.now() - fun.startAt));
  const timer = $('#run-timer');
  timer.textContent = (remain / 1000).toFixed(1) + 's';
  timer.classList.toggle('warning', remain < 5000 && remain >= 3000);
  timer.classList.toggle('danger', remain < 3000);

  paintRec({ landmarks: lm, count: Math.floor(fun.displayPoints), startAt: fun.startAt, duration: fun.duration, fps });

  if (remain <= 0) finishFun();
}

function maybeSpawnChallenge() {
  if (fun.activeChallenge && Date.now() < fun.challengeUntil) return;
  if (Math.random() > 0.02) return; // ~2% par tick de mouvement → ~1-2/session
  fun.activeChallenge = CHALLENGES[Math.floor(Math.random() * CHALLENGES.length)];
  fun.challengeUntil = Date.now() + 8000;
  fun.challengeDone = false;
  showToast(`🎯 Défi : ${fun.activeChallenge.label} (×${fun.activeChallenge.mult})`, 2500);
  earcon('tada');
}

async function finishFun() {
  stopFunLoop();
  const blob = await stopRec();
  magic.setEnabled(false);
  earcon('fin');
  // ID commun vidéo + session (replay vidéo dans l'Historique)
  const sessionId = String(Date.now());

  // Persistance vidéo IndexedDB (5 dernières, auto-suppression — VI-04)
  if (blob) {
    try {
      await saveVideo(sessionId, blob, { mode: 'fun' });
      await trimVideos(5);
    } catch { /* IndexedDB indisponible */ }
  }

  // Défi réussi ? (temps écoulé avec défi actif)
  const challengeWon = !!(fun.activeChallenge && !fun.challengeDone && Date.now() < fun.challengeUntil);
  if (challengeWon) {
    fun.points += 50;
    fun.challengeDone = true;
  }
  const total = fun.points;
  const newCumul = fun.totalCumul + total;
  set(KEYS_FUN_TOTAL, newCumul);
  fun.totalCumul = newCumul;

  const rec = getRecord('fun');
  const isRecord = total > rec;
  const result = {
    id: sessionId,
    mode: 'fun',
    score: total,
    metric: 'fun',
    count: total,
    duration: fun.duration,
    date: new Date().toISOString(),
    blob
  };
  fun.result = result;

  $('#result-score').textContent = String(total);
  $('#result-label').textContent = 'points Fun';
  $('#result-record').classList.toggle('hidden', !isRecord);
  $('#result-cadence').textContent = `${newCumul} pts cumulés`;
  $('#result-regularite').textContent = `Boost : ×${currentBoost(newCumul)?.mult ?? 1}`;
  $('#result-mode').textContent = 'Fun · Danse libre';
  $('#result-tempo').textContent = `${Math.round(fun.duration / 1000)}s`;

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
    mode: 'fun',
    score: total,
    pointsFun: total,
    challengesWon: challengeWon ? 1 : 0,
    cadence: 0,
    regularity: 0,
    duration: fun.duration,
    date: result.date,
    recordBreak: isRecord
  });

  router.show('result', { transition: 'forward', replace: true });
}

const KEYS_FUN_TOTAL = 'fun_total_points';

/* ---------- Init ---------- */

function initFun() {
  const guarded = (fn) => (...a) => {
    if (state.get().selectedMode !== 'fun') return;
    fn(...a);
  };

  fun.duration = 30000;
  $('#fun-back')?.addEventListener('click', guarded(() => router.back()));
  $('#fun-cta')?.addEventListener('click', guarded(async () => {
    if (launching) return;
    if (!getCalibration()) {
      enterFunCalibration();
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
    startFunCountdown();
  }));

  // Boutons partagés
  $('#cal-retry')?.addEventListener('click', guarded(() => {
    closeCamera();
    enterFunCalibration(true); // remplace l'écran courant : pile bornée
  }));
  $('#cal-skip')?.addEventListener('click', guarded(() => {
    if (getCalibration()) {
      stopCalLoop();
      startFunCountdown();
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
    if (state.get().selectedMode !== 'fun') return;
    stopCalLoop();
    closeCamera();
  });
  router.onBack('countdown', () => {
    if (state.get().selectedMode !== 'fun') return;
    closeCamera();
  });
  router.onBack('run', () => {
    if (state.get().selectedMode !== 'fun') return;
    stopFunLoop();
    void stopRec().catch(() => {}); // enregistrement en cours → abandonné
    magic.setEnabled(false);
    closeCamera();
  });
  router.onBack('result', () => {
    if (state.get().selectedMode !== 'fun') return;
    magic.setEnabled(false);
    closeCamera();
  });
  $('#run-stop')?.addEventListener('click', guarded(() => {
    stopFunLoop();
    finishFun();
  }));
  $('#result-retry')?.addEventListener('click', guarded(() => {
    closeCamera();
    enterFunCalibration(true); // remplace le résultat : la pile reste bornée
  }));
  $('#run-flip')?.addEventListener('click', guarded(() => nextCamera()));
  $('#result-home')?.addEventListener('click', guarded(() => {
    closeCamera();
    magic.setEnabled(false);
    router.show('home', { transition: 'back' });
  }));
  $('#share-card')?.addEventListener('click', guarded(async () => {
    if (!fun.result) return;
    const res = await shareCard(fun.result);
    if (res?.ok) updateSession(fun.result.id, { shared: true });
  }));
  $('#share-video')?.addEventListener('click', guarded(async () => {
    if (!fun.result) return;
    const res = await shareVideo();
    if (res?.ok) updateSession(fun.result.id, { shared: true });
  }));
  $('#replay-play')?.addEventListener('click', guarded(() => {
    const v = $('#replay-video');
    if (!v.src) return;
    if (v.paused) v.play();
    else v.pause();
  }));
}

export { initFun, renderFunConfig, fun, CHALLENGES };
