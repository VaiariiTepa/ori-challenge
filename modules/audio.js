/* ============================================================
   ORI-CHALLENGE — AUDIO (Feature 3)
   Source : ROADMAP Feature 3, PLAN-REFONTE §6.3/§6.6
   AudioContext lazy, 3 pistes synthétisées (Pahu 120 / Ukulélé
   100 / Ambiance 80), import utilisateur, mapping cadence→BPM
   (piecewise linear, 0.7×–1.5×), fade out, earcons.
   ============================================================ */

import { getSettings } from './storage.js';

let ctx = null;
let masterGain = null;
let musicVolume = 0.9;
let effectsVolume = 1;

function soundEnabled() {
  if (typeof localStorage === 'undefined') return true;
  try { return getSettings().sound !== false; } catch { return true; }
}

/* ---------- Context (lazy, user gesture requis) ---------- */

function ensureCtx() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    try {
      const saved = JSON.parse(localStorage.getItem('ori-settings') || '{}');
      musicVolume = Math.max(0, Math.min(1, Number(saved.musicVolume ?? musicVolume)));
      effectsVolume = Math.max(0, Math.min(1, Number(saved.effectsVolume ?? effectsVolume)));
    } catch { /* réglages absents ou corrompus : valeurs sûres */ }
    masterGain = ctx.createGain();
  masterGain.gain.value = 1;
    masterGain.connect(ctx.destination);
  }
  if (ctx.state === 'suspended') ctx.resume().catch(() => {});
  return ctx;
}

// Déverrouille l'AudioContext au premier geste utilisateur (impératif iOS) :
// le premier appel audio ayant lieu après la chaîne de countdown setTimeout
// (hors geste), sans unlock la session démarre muette et playTrack se tait
// sans lever de garde-fou. Idempotent, sans frais une fois le contexte running.
let _audioUnlocked = false;
function unlockAudio() {
  if (_audioUnlocked) return;
  const c = ensureCtx();
  if (!c) return;
  const unlock = () => {
    try { c.resume(); } catch { /* ignore */ }
    _audioUnlocked = c.state === 'running';
  };
  unlock();
  // Au cas où resume() est asynchrone et pas immédiat, on retente au prochain
  // geste : remove-after-running pour ne pas surcharger.
  const opts = { once: true, passive: true };
  window.addEventListener('pointerdown', unlock, opts);
  window.addEventListener('keydown', unlock, opts);
  window.addEventListener('touchend', unlock, opts);
}

// Indique si le contexte est réellement utilisable (running). Permet à
// playTrack/earcon de signaler proprement une session silencieuse (ex. iOS
// sans geste) plutôt que de retourner true muet.
function audioReady() {
  return !!ctx && ctx.state === 'running';
}

/* ---------- Mapping cadence → playbackRate (CDC §6.6) ---------- */

function cadenceToRate(cadence) {
  // P1-02 : garde-fou NaN/Infinity → retour neutre 1× (évite rate NaN qui coupe la piste)
  if (!Number.isFinite(cadence)) return 1;
  // piecewise linear, plafonné 0.7–1.5
  let rate;
  if (cadence <= 3) rate = 0.7 + (cadence - 1) * 0.15;
  else rate = 1.0 + (cadence - 3) * 0.25;
  return Math.max(0.7, Math.min(1.5, rate));
}

function rateToBpm(baseBpm, rate) {
  return Math.round(baseBpm * rate);
}

/* ---------- Synthèse de pistes (boucles libres de droits) ---------- */

// Petites utilitaires de synthèse
function synthNote(dest, t0, freq, dur, { type = 'sine', vol = 0.25, attack = 0.005 } = {}) {
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type;
  o.frequency.value = freq;
  g.gain.setValueAtTime(0, t0);
  g.gain.linearRampToValueAtTime(vol, t0 + attack);
  g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
  o.connect(g).connect(dest);
  o.start(t0);
  o.stop(t0 + dur + 0.05);
}

function synthKick(dest, t0, vol = 0.6) {
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = 'sine';
  o.frequency.setValueAtTime(150, t0);
  o.frequency.exponentialRampToValueAtTime(45, t0 + 0.12);
  g.gain.setValueAtTime(vol, t0);
  g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.18);
  o.connect(g).connect(dest);
  o.start(t0);
  o.stop(t0 + 0.2);
}

function synthShaker(dest, t0, vol = 0.12) {
  const dur = 0.06;
  const buf = ctx.createBuffer(1, ctx.sampleRate * dur, ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length);
  const src = ctx.createBufferSource();
  src.buffer = buf;
  const g = ctx.createGain();
  g.gain.value = vol;
  const hp = ctx.createBiquadFilter();
  hp.type = 'highpass';
  hp.frequency.value = 4000;
  src.connect(hp).connect(g).connect(dest);
  src.start(t0);
}

function synthWave(dest, t0, dur, vol = 0.15) {
  // bruit basse fréquence filtré (vagues)
  const buf = ctx.createBuffer(1, ctx.sampleRate * dur, ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < data.length; i++) {
    data[i] = (Math.random() * 2 - 1) * Math.sin(i / 220) * 0.5;
  }
  const src = ctx.createBufferSource();
  src.buffer = buf;
  src.loop = true;
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = 400;
  const g = ctx.createGain();
  g.gain.value = vol;
  src.connect(lp).connect(g).connect(dest);
  src.start(t0);
  return src;
}

// Pahu : tambour traditionnel (kick pattern 4/4, 120 BPM)
function buildPahu(seconds) {
  const bpm = 120;
  const beat = 60 / bpm;
  const total = seconds * ctx.sampleRate;
  const buf = ctx.createBuffer(1, total, ctx.sampleRate);
  const bus = ctx.createGain();
  bus.gain.value = 1;
  // On "rend" dans le buffer via un offline-like : on joue dans un gain
  // branché sur un BufferDestination simulé — plus simple : pattern temps réel.
  // Pour un buffer réutilisable, on génère les échantillons directement.
  const data = buf.getChannelData(0);
  const t0 = ctx.currentTime; // repère fictif — on génère en mémoire
  // kick sur les temps 1 et 3, tom léger sur 2 et 4
  for (let t = 0; t < seconds; t += beat) {
    const idx = Math.round(t * ctx.sampleRate);
    const isMain = Math.round((t / beat) % 2) === 0;
    const amp = isMain ? 0.55 : 0.3;
    const f0 = isMain ? 150 : 110;
    for (let i = 0; i < 0.18 * ctx.sampleRate && idx + i < data.length; i++) {
      const env = Math.exp(-i / (0.06 * ctx.sampleRate));
      const f = f0 * Math.exp(-i / (0.05 * ctx.sampleRate)) + 40;
      data[idx + i] += amp * env * Math.sin(2 * Math.PI * f * (i / ctx.sampleRate));
    }
    // shaker sur les contretemps
    const off = t + beat / 2;
    if (off < seconds) {
      const oidx = Math.round(off * ctx.sampleRate);
      for (let i = 0; i < 0.04 * ctx.sampleRate && oidx + i < data.length; i++) {
        data[oidx + i] += 0.06 * (Math.random() * 2 - 1) * (1 - i / (0.04 * ctx.sampleRate));
      }
    }
  }
  void t0;
  void bus;
  return buf;
}

// Ukulélé : arpège doux (100 BPM), progression I–V–vi–IV simplifiée
function buildUkulele(seconds) {
  const bpm = 100;
  const beat = 60 / bpm;
  const buf = ctx.createBuffer(1, seconds * ctx.sampleRate, ctx.sampleRate);
  const data = buf.getChannelData(0);
  // notes (fréquences) — C Am F G en arpège
  const chords = [
    [261.63, 329.63, 392.0],   // C
    [220.0, 261.63, 329.63],   // Am
    [174.61, 220.0, 261.63],   // F
    [196.0, 246.94, 293.66]    // G
  ];
  let chordIdx = 0;
  const beatsPerChord = 4;
  let beatCount = 0;
  for (let t = 0; t < seconds; t += beat / 2) {
    // note toutes les croches
    const chord = chords[chordIdx];
    const note = chord[Math.floor(beatCount % 4) % chord.length];
    const idx = Math.round(t * ctx.sampleRate);
    const dur = 0.35 * ctx.sampleRate;
    for (let i = 0; i < dur && idx + i < data.length; i++) {
      const env = Math.exp(-i / (0.08 * ctx.sampleRate));
      data[idx + i] += 0.12 * env * Math.sin(2 * Math.PI * note * (i / ctx.sampleRate));
    }
    beatCount++;
    if (beatCount >= beatsPerChord * 2) {
      beatCount = 0;
      chordIdx = (chordIdx + 1) % chords.length;
    }
  }
  return buf;
}

// Ambiance : vagues + percussions douces (80 BPM)
function buildAmbiance(seconds) {
  const bpm = 80;
  const beat = 60 / bpm;
  const buf = ctx.createBuffer(1, seconds * ctx.sampleRate, ctx.sampleRate);
  const data = buf.getChannelData(0);
  // vagues continues
  for (let i = 0; i < data.length; i++) {
    data[i] += 0.1 * (Math.random() * 2 - 1) * (0.5 + 0.5 * Math.sin(i / (0.8 * ctx.sampleRate)));
  }
  // percussions douces (tous les 2 temps)
  for (let t = 0; t < seconds; t += beat * 2) {
    const idx = Math.round(t * ctx.sampleRate);
    for (let i = 0; i < 0.08 * ctx.sampleRate && idx + i < data.length; i++) {
      data[idx + i] += 0.1 * (Math.random() * 2 - 1) * (1 - i / (0.08 * ctx.sampleRate));
    }
  }
  return buf;
}

/* ---------- Piste manager ---------- */

const TRACKS = {
  pahu: { id: 'pahu', label: 'Pahu', bpm: 120, build: buildPahu },
  ukulele: { id: 'ukulele', label: 'Ukulélé', bpm: 100, build: buildUkulele },
  ambiance: { id: 'ambiance', label: 'Ambiance', bpm: 80, build: buildAmbiance }
};

const playback = {
  source: null,
  buffer: null,
  gain: null,
  trackId: null,
  baseBpm: 120,
  rate: 1,
  startOffset: 0,
  startCtxTime: 0,
  playing: false,
  loopStart: 0,
  loopEnd: 0,
  userTrack: null // { name, buffer }
};

function getBufferForTrack(trackId) {
  const tr = TRACKS[trackId];
  if (!tr) return null;
  return tr.build(16); // boucle de 16s
}

function playTrack(trackId, { start = 0, end = 0, rate = 1 } = {}) {
  if (!soundEnabled()) return false;
  const c = ensureCtx();
  if (!c) return false;
  // Garde-fou iOS : si le contexte n'est pas running (aucun geste reçu),
  // ne prétend pas lire — permet aux appelants d'afficher « session
  // silencieuse » au lieu de démarrer muet en croyant que tout va bien.
  if (c.state !== 'running') return false;

  stopPlayback();
  if (masterGain) {
    try {
      masterGain.gain.cancelScheduledValues(c.currentTime);
      masterGain.gain.setValueAtTime(1.0, c.currentTime);
    } catch {
      masterGain.gain.value = 1.0;
    }
  }

  let buffer;
  let baseBpm = TRACKS[trackId]?.bpm || 120;
  if (trackId === 'user' && playback.userTrack) {
    buffer = playback.userTrack.buffer;
    baseBpm = playback.userTrack.bpm || 100;
  } else {
    buffer = getBufferForTrack(trackId);
  }
  if (!buffer) return false;

  // §5.8 : valider la plage avant de boucler — exiger 0 <= start < end <= durée.
  // Plage invalide → repli sur la boucle complète plutôt qu'un bouclage corrompu.
  let loopStart = Math.max(0, start);
  let loopEnd = end > 0 ? Math.min(end, buffer.duration) : buffer.duration;
  if (!(loopStart < loopEnd)) {
    loopStart = 0;
    loopEnd = buffer.duration;
  }

  playback.buffer = buffer;
  playback.trackId = trackId;
  playback.baseBpm = baseBpm;
  playback.rate = rate;
  playback.loopStart = loopStart;
  playback.loopEnd = loopEnd;
  playback.startOffset = playback.loopStart;

  playback.source = c.createBufferSource();
  playback.source.buffer = buffer;
  playback.source.playbackRate.value = rate;
  playback.source.loop = true;
  // §5.8 : la boucle porte réellement sur le passage sélectionné (sinon elle
  // repartait du début du buffer entier).
  playback.source.loopStart = loopStart;
  playback.source.loopEnd = loopEnd;

  playback.gain = c.createGain();
  playback.gain.gain.value = 0.0;
  playback.gain.connect(masterGain);

  playback.source.connect(playback.gain);
  playback.startCtxTime = c.currentTime;
  playback.source.start(0, loopStart);
  playback.source.stop(c.currentTime + 9999); // garde en vie

  // fade in 300ms
  playback.gain.gain.linearRampToValueAtTime(0.8 * musicVolume, c.currentTime + 0.3);
  playback.playing = true;
  return true;
}

function setRate(rate, { smooth = 0.15 } = {}) {
  const c = ensureCtx();
  playback.rate = Math.max(0.7, Math.min(1.5, rate));
  if (playback.source && c) {
    playback.source.playbackRate.setTargetAtTime(playback.rate, c.currentTime, smooth);
  }
}

function fadeOut(dur = 1.5) {
  const c = ensureCtx();
  if (!c || !playback.gain) return;
  playback.gain.gain.cancelScheduledValues(c.currentTime);
  playback.gain.gain.setValueAtTime(playback.gain.gain.value, c.currentTime);
  playback.gain.gain.linearRampToValueAtTime(0.0, c.currentTime + dur);
  playback.playing = false;
}

function stopPlayback() {
  const c = ensureCtx();
  if (playback.source) {
    try { playback.source.stop(); } catch { /* déjà arrêté */ }
    try { playback.source.disconnect(); } catch { /* ignore */ }
    playback.source = null;
  }
  if (playback.gain) {
    try { playback.gain.disconnect(); } catch { /* ignore */ }
    playback.gain = null;
  }
  playback.playing = false;
  stopAudioCapture();
  void c;
}

function pauseAudio() {
  try { if (ctx?.state === 'running') void ctx.suspend(); } catch { /* ignore */ }
}

function resumeAudio() {
  try { if (ctx?.state === 'suspended') void ctx.resume(); } catch { /* ignore */ }
}

/* ---------- Fade de silence (P0 audit §9 / mode Rythmé) ---------- */

let lastMovementAt = 0;
let silenceFadeStarted = false;
const SILENCE_MS = 2000;  // sans mouvement pendant 2s → fade vers zéro
const FADE_OUT_S = 1.5;   // en 1,5s
const FADE_IN_S = 0.5;    // reprise progressive au retour du mouvement

/** À appeler à chaque frame avec mouvement détecté. */
function markMovement(now = performance.now()) {
  lastMovementAt = now;
  silenceFadeStarted = false;
}

/** Appelé à chaque tick : fade vers zéro si plus de 2s sans mouvement. */
function updateSilenceFade(now = performance.now()) {
  if (!masterGain || !ctx) return;
  if (now - lastMovementAt < SILENCE_MS || silenceFadeStarted) return;
  silenceFadeStarted = true;
  const t = ctx.currentTime;
  masterGain.gain.cancelScheduledValues(t);
  masterGain.gain.setValueAtTime(masterGain.gain.value, t);
  masterGain.gain.linearRampToValueAtTime(0, t + FADE_OUT_S);
}

/** Reprise progressive au retour du mouvement (après un fade). */
function resumeAudioFromMovement() {
  if (!masterGain || !ctx || !silenceFadeStarted) return;
  silenceFadeStarted = false;
  const t = ctx.currentTime;
  masterGain.gain.cancelScheduledValues(t);
  masterGain.gain.setValueAtTime(masterGain.gain.value, t);
  // P0-02 : restauration à 1 (gain nominal), pas 0.9 hardcodé qui laissait le master atténué
  masterGain.gain.linearRampToValueAtTime(1, t + FADE_IN_S);
}

function setMusicVolume(value) {
  musicVolume = Math.max(0, Math.min(1, Number(value) || 0));
  if (playback.gain && ctx) {
    playback.gain.gain.setTargetAtTime(0.8 * musicVolume, ctx.currentTime, 0.04);
  }
  return musicVolume;
}

function setEffectsVolume(value) {
  effectsVolume = Math.max(0, Math.min(1, Number(value) || 0));
  return effectsVolume;
}

/* ---------- Import utilisateur ---------- */

/** Taille max d'un import audio : 50 Mo (P0 audit §13 / §18-9). */
const MAX_AUDIO_BYTES = 50 * 1024 * 1024;
const MAX_AUDIO_DURATION_SECONDS = 10 * 60;

/** Types MIME audio acceptés (P0 audit §13). */
const ALLOWED_AUDIO_MIME = new Set([
  'audio/mpeg', 'audio/mp3', 'audio/wav', 'audio/x-wav',
  'audio/ogg', 'audio/webm', 'audio/mp4', 'audio/x-m4a',
  'audio/aac', 'audio/flac', 'audio/x-flac'
]);

const ALLOWED_AUDIO_EXT = /\.(mp3|wav|ogg|webm|m4a|mp4|aac|flac)$/i;

/**
 * P0 audit §18-9 : valide un fichier audio AVANT import (taille, MIME,
 * extension). Renvoie true ou lève une Error avec un message compréhensible.
 */
function validateAudioFile(file) {
  if (!file) throw new Error('Aucun fichier sélectionné');
  if (file.size <= 0) throw new Error('Fichier vide');
  if (file.size > MAX_AUDIO_BYTES) {
    throw new Error('Le fichier audio est trop volumineux (max 50 Mo)');
  }
  if (file.type && !ALLOWED_AUDIO_MIME.has(file.type)) {
    throw new Error('Format audio non supporté');
  }
  if (!ALLOWED_AUDIO_EXT.test(file.name)) {
    throw new Error('Extension audio non reconnue (.mp3, .wav, .ogg, .webm, .m4a, .aac, .flac)');
  }
  return true;
}

async function probeAudioDuration(file) {
  if (typeof Audio === 'undefined' || typeof URL?.createObjectURL !== 'function') return null;
  const url = URL.createObjectURL(file);
  try {
    const element = new Audio();
    return await new Promise((resolve) => {
      let settled = false;
      const finish = (duration) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        element.removeAttribute('src');
        element.load?.();
        URL.revokeObjectURL(url);
        resolve(Number.isFinite(duration) ? duration : null);
      };
      const timer = setTimeout(() => finish(null), 4000);
      element.preload = 'metadata';
      element.onloadedmetadata = () => finish(element.duration);
      element.onerror = () => finish(null);
      element.src = url;
    });
  } catch {
    URL.revokeObjectURL(url);
    return null;
  }
}

function validateAudioDuration(duration) {
  if (Number.isFinite(duration) && duration > MAX_AUDIO_DURATION_SECONDS) {
    throw new Error('La musique est trop longue (maximum 10 minutes)');
  }
}

async function importUserTrack(file) {
  validateAudioFile(file);
  validateAudioDuration(await probeAudioDuration(file));
  const c = ensureCtx();
  if (!c) return null;
  const arrayBuffer = await file.arrayBuffer();
  let buffer;
  try {
    buffer = await c.decodeAudioData(arrayBuffer);
  } catch (cause) {
    const error = new Error('Le fichier est reconnu, mais sa piste audio ne peut pas être décodée sur cet appareil. Essaie un MP3 ou WAV standard, notamment sur Safari/iOS.');
    error.code = 'ERR_AUDIO_DECODE';
    error.cause = cause;
    throw error;
  }
  validateAudioDuration(buffer.duration);
  playback.userTrack = {
    name: file.name.replace(/\.(mp3|wav|ogg|m4a|webm|mp4|aac|flac)$/i, ''),
    buffer,
    bpm: 100, // §8 : étiquette honnête « BPM estimé » — pas d'analyse réelle en v1
    bpmEstimated: true
  };
  return playback.userTrack;
}

/* ---------- Capture audio pour le replay (P0 audit §18-7) ---------- */

let captureDest = null; // MediaStreamAudioDestinationNode (audio du replay)

/**
 * Retourne un flux audio (MediaStream) issu du masterGain, prêt à être ajouté
 * au flux vidéo du MediaRecorder — l'audio entendu pendant le run est alors
 * réellement présent dans la vidéo. Null si non supporté.
 */
function createAudioCapture() {
  const c = ensureCtx();
  if (!c || typeof c.createMediaStreamDestination !== 'function') return null;
  try {
    if (!captureDest) {
      captureDest = c.createMediaStreamDestination();
      masterGain.connect(captureDest);
    }
    return captureDest.stream;
  } catch {
    return null;
  }
}

/** Coupe la capture (fin d'enregistrement / stopPlayback).
 *  Compatibilité Safari : `disconnect(destinationNode)` n'est fiable qu'à
 *  partir de Safari 14.1 — avant, il déconnectait TOUTES les sorties (donc
 *  aussi ctx.destination → plus aucun son ensuite). On déconnecte tout puis
 *  on rebranche la destination : portable partout, et masterGain ne se
 *  connecte qu'à ctx.destination et à captureDest. */
function stopAudioCapture() {
  if (captureDest && masterGain) {
    try {
      masterGain.disconnect();
      if (ctx) masterGain.connect(ctx.destination);
    } catch { /* ignore */ }
  }
  captureDest = null;
}

/* ---------- Earcons (sons d'interaction, CDC §11.2) ---------- */

function synthToere(dest, t0, freq = 820, vol = 0.5) {
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  const bp = ctx.createBiquadFilter();
  o.type = 'sawtooth';
  o.frequency.setValueAtTime(freq, t0);
  o.frequency.exponentialRampToValueAtTime(freq * 0.85, t0 + 0.08);
  bp.type = 'bandpass';
  bp.frequency.value = freq * 1.2;
  bp.Q.value = 4.0;
  g.gain.setValueAtTime(vol, t0);
  g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.09);
  o.connect(bp).connect(g).connect(dest);
  o.start(t0);
  o.stop(t0 + 0.1);
}

function synthPahu(dest, t0, vol = 0.8) {
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = 'sine';
  o.frequency.setValueAtTime(120, t0);
  o.frequency.exponentialRampToValueAtTime(42, t0 + 0.25);
  g.gain.setValueAtTime(vol, t0);
  g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.35);
  o.connect(g).connect(dest);
  o.start(t0);
  o.stop(t0 + 0.38);
}

function earcon(kind) {
  if (!soundEnabled()) return;
  const c = ensureCtx();
  if (!c) return;
  const t0 = c.currentTime;
  const g = c.createGain();
  g.gain.value = 0.5 * effectsVolume;
  // P1-01 : bypass du masterGain (mis à 0 par le fade silence) → earcon toujours audible
  g.connect(c.destination);

  switch (kind) {
    case 'toere':     // Claquement sec To'ere
      synthToere(g, t0, 780, 0.6);
      break;
    case 'toere-high': // To'ere aigu
      synthToere(g, t0, 940, 0.65);
      break;
    case 'pahu':      // Frappe résonnante Pahu (GO!)
      synthPahu(g, t0, 0.9);
      synthToere(g, t0, 880, 0.4);
      break;
    case 'tick':      // roulement — 760 Hz
      synthNote(g, t0, 760, 0.08, { type: 'sine', vol: 0.3 });
      break;
    case 'dizaine':   // 1046 Hz
      synthNote(g, t0, 1046, 0.2, { type: 'sine', vol: 0.4 });
      break;
    case 'record':    // fanfare 880→1320
      synthNote(g, t0, 880, 0.12, { type: 'triangle', vol: 0.4 });
      synthNote(g, t0 + 0.12, 1108, 0.12, { type: 'triangle', vol: 0.4 });
      synthNote(g, t0 + 0.24, 1320, 0.2, { type: 'triangle', vol: 0.4 });
      break;
    case 'go':        // 660 Hz percussif
      synthPahu(g, t0, 0.85);
      break;
    case 'fin':       // 660→440 descendant
      synthNote(g, t0, 660, 0.25, { type: 'sine', vol: 0.35 });
      synthNote(g, t0 + 0.2, 440, 0.3, { type: 'sine', vol: 0.35 });
      break;
    case 'ok':        // 880 Hz
      synthNote(g, t0, 880, 0.15, { type: 'sine', vol: 0.3 });
      break;
    case 'error':     // 220 Hz grave
      synthNote(g, t0, 220, 0.25, { type: 'sawtooth', vol: 0.2 });
      break;
    case 'tada':      // 523→784→1046
      synthNote(g, t0, 523, 0.12, { type: 'triangle', vol: 0.35 });
      synthNote(g, t0 + 0.1, 784, 0.12, { type: 'triangle', vol: 0.35 });
      synthNote(g, t0 + 0.2, 1046, 0.2, { type: 'triangle', vol: 0.35 });
      break;
    case 'click':     // 1800 Hz subtil
      synthNote(g, t0, 1800, 0.04, { type: 'sine', vol: 0.12 });
      break;
    default:
      break;
  }
  // libération du gain
  g.gain.setValueAtTime(g.gain.value, t0 + 0.4);
  g.gain.linearRampToValueAtTime(0.001, t0 + 0.6);
  setTimeout(() => { try { g.disconnect(); } catch { /* ignore */ } }, 800);
}

export {
  ensureCtx, TRACKS, playTrack, stopPlayback, pauseAudio, resumeAudio, fadeOut, setRate,
  cadenceToRate, rateToBpm, importUserTrack, validateAudioFile, validateAudioDuration,
  MAX_AUDIO_DURATION_SECONDS, earcon,
  createAudioCapture,
  setMusicVolume, setEffectsVolume,
  markMovement, updateSilenceFade, resumeAudioFromMovement,
  unlockAudio, audioReady
};
