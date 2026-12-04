/* ============================================================
   ORI-CHALLENGE — AUDIO (Feature 3)
   Source : ROADMAP Feature 3, PLAN-REFONTE §6.3/§6.6
   AudioContext lazy, 3 pistes synthétisées (Pahu 120 / Ukulélé
   100 / Ambiance 80) bouclant sur un nombre entier de mesures,
   import utilisateur (plafond mémoire de décodage), mapping
   cadence→BPM (piecewise linear, 0.7×–1.5×), fade out, earcons.
   ============================================================ */

import { getSettings } from './storage.js';

const DEFAULT_MUSIC_VOLUME = 0.9;
const DEFAULT_EFFECTS_VOLUME = 1;

let ctx = null;
let masterGain = null;
let musicVolume = DEFAULT_MUSIC_VOLUME;
let effectsVolume = DEFAULT_EFFECTS_VOLUME;

/** Volume 0..1 ; valeur non numérique (null, '', 'abc', objet…) → `fallback`
 *  (AUD-21 : un réglage corrompu ne doit jamais produire un gain NaN). */
function toVolume(value, fallback) {
  if (value === null || value === undefined || value === '' || typeof value === 'boolean') return fallback;
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(0, Math.min(1, n));
}

function soundEnabled() {
  if (typeof localStorage === 'undefined') return true;
  try { return getSettings().sound !== false; } catch { return true; }
}

/** AUD-04 : reprend le contexte dans tout état autre que running/closed
 *  (`suspended`, `interrupted` iOS…). Rejet de resume() toujours capturé.
 *  Renvoie la promesse de reprise (ou null). */
function resumeIfNeeded(c) {
  if (!c || c.state === 'running' || c.state === 'closed') return null;
  try {
    const p = c.resume();
    if (p && typeof p.then === 'function') {
      return p.catch(() => { /* reprise refusée (hors geste) : on réessaiera */ });
    }
  } catch { /* resume indisponible */ }
  return null;
}

/* ---------- Context (lazy, user gesture requis) ---------- */

function ensureCtx() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    try {
      const saved = JSON.parse(localStorage.getItem('ori-settings') || '{}');
      musicVolume = toVolume(saved.musicVolume, DEFAULT_MUSIC_VOLUME);
      effectsVolume = toVolume(saved.effectsVolume, DEFAULT_EFFECTS_VOLUME);
    } catch { /* réglages absents ou corrompus : valeurs sûres */ }
    masterGain = ctx.createGain();
    masterGain.gain.value = 1;
    masterGain.connect(ctx.destination);
  }
  resumeIfNeeded(ctx);
  return ctx;
}

// Déverrouille l'AudioContext au premier geste utilisateur (impératif iOS) :
// le premier appel audio ayant lieu après la chaîne de countdown setTimeout
// (hors geste), sans unlock la session démarre muette et playTrack se tait
// sans lever de garde-fou. Idempotent, sans frais une fois le contexte running.
// AUD-04 : l'état « déverrouillé » est constaté APRÈS résolution de resume()
// (resume est asynchrone : lire c.state juste après l'appel lisait l'ancien état).
let _audioUnlocked = false;
function unlockAudio() {
  if (_audioUnlocked) return;
  const c = ensureCtx();
  if (!c) return;
  const unlock = () => {
    if (_audioUnlocked) return;
    const pending = resumeIfNeeded(c);
    _audioUnlocked = c.state === 'running';
    if (pending) pending.then(() => { _audioUnlocked = c.state === 'running'; });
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

/* AUD-12 : chaque boucle synthétique dure un nombre ENTIER de mesures 4/4
   (LOOP_BARS mesures) → le raccord de boucle tombe sur un temps fort, sans
   décalage rythmique. Pahu 120 BPM → 16 s ; Ukulélé 100 BPM → 19,2 s (deux
   tours de la grille C–Am–F–G) ; Ambiance 80 BPM → 24 s. */
const BEATS_PER_BAR = 4;
const LOOP_BARS = 8;
const TRACK_BPM = { pahu: 120, ukulele: 100, ambiance: 80 };

/** Durée (s) d'une boucle de LOOP_BARS mesures 4/4 au tempo donné. */
function loopSecondsFor(bpm) {
  return (LOOP_BARS * BEATS_PER_BAR * 60) / bpm;
}

function makeLoopBuffer(seconds) {
  return ctx.createBuffer(1, Math.round(seconds * ctx.sampleRate), ctx.sampleRate);
}

// Pahu : tambour traditionnel (kick pattern 4/4, 120 BPM). Les échantillons
// sont générés directement dans le buffer ; la queue d'une frappe qui dépasse
// la fin reprend au début (indice modulo) → raccord de boucle sans coupure.
function buildPahu(seconds) {
  const sr = ctx.sampleRate;
  const beat = 60 / TRACK_BPM.pahu;
  const buf = makeLoopBuffer(seconds);
  const data = buf.getChannelData(0);
  const len = data.length;
  const beats = Math.round(seconds / beat);
  const kickLen = Math.round(0.18 * sr);
  const shakerLen = Math.round(0.04 * sr);
  for (let b = 0; b < beats; b++) {
    // kick sur les temps 1 et 3, tom léger sur 2 et 4
    const idx = Math.round(b * beat * sr);
    const isMain = b % 2 === 0;
    const amp = isMain ? 0.55 : 0.3;
    const f0 = isMain ? 150 : 110;
    for (let i = 0; i < kickLen; i++) {
      const env = Math.exp(-i / (0.06 * sr));
      const f = f0 * Math.exp(-i / (0.05 * sr)) + 40;
      data[(idx + i) % len] += amp * env * Math.sin(2 * Math.PI * f * (i / sr));
    }
    // shaker sur les contretemps
    const oidx = Math.round((b + 0.5) * beat * sr);
    for (let i = 0; i < shakerLen; i++) {
      data[(oidx + i) % len] += 0.06 * (Math.random() * 2 - 1) * (1 - i / shakerLen);
    }
  }
  return buf;
}

// Ukulélé : arpège doux (100 BPM), progression I–V–vi–IV simplifiée
function buildUkulele(seconds) {
  const sr = ctx.sampleRate;
  const beat = 60 / TRACK_BPM.ukulele;
  const buf = makeLoopBuffer(seconds);
  const data = buf.getChannelData(0);
  const len = data.length;
  // notes (fréquences) — C Am F G en arpège
  const chords = [
    [261.63, 329.63, 392.0],   // C
    [220.0, 261.63, 329.63],   // Am
    [174.61, 220.0, 261.63],   // F
    [196.0, 246.94, 293.66]    // G
  ];
  const eighthsPerChord = BEATS_PER_BAR * 2; // un accord par mesure, note à chaque croche
  const eighths = Math.round((seconds / beat) * 2);
  const noteLen = Math.round(0.35 * sr);
  for (let e = 0; e < eighths; e++) {
    const chord = chords[Math.floor(e / eighthsPerChord) % chords.length];
    const step = e % eighthsPerChord;
    const note = chord[(step % 4) % chord.length];
    const idx = Math.round(e * (beat / 2) * sr);
    for (let i = 0; i < noteLen; i++) {
      const env = Math.exp(-i / (0.08 * sr));
      data[(idx + i) % len] += 0.12 * env * Math.sin(2 * Math.PI * note * (i / sr));
    }
  }
  return buf;
}

// Ambiance : vagues + percussions douces (80 BPM)
function buildAmbiance(seconds) {
  const sr = ctx.sampleRate;
  const beat = 60 / TRACK_BPM.ambiance;
  const buf = makeLoopBuffer(seconds);
  const data = buf.getChannelData(0);
  const len = data.length;
  // vagues continues : nombre entier de houles dans la boucle (période ≈ 5 s)
  const swellPeriodS = 2 * Math.PI * 0.8;
  const swells = Math.max(1, Math.round(seconds / swellPeriodS));
  const swellStep = (2 * Math.PI * swells) / len;
  for (let i = 0; i < len; i++) {
    data[i] += 0.1 * (Math.random() * 2 - 1) * (0.5 + 0.5 * Math.sin(i * swellStep));
  }
  // percussions douces (tous les 2 temps)
  const hits = Math.round(seconds / (beat * 2));
  const hitLen = Math.round(0.08 * sr);
  for (let h = 0; h < hits; h++) {
    const idx = Math.round(h * beat * 2 * sr);
    for (let i = 0; i < hitLen; i++) {
      data[(idx + i) % len] += 0.1 * (Math.random() * 2 - 1) * (1 - i / hitLen);
    }
  }
  return buf;
}

/* ---------- Piste manager ---------- */

const TRACKS = {
  pahu: { id: 'pahu', label: 'Pahu', bpm: TRACK_BPM.pahu, build: buildPahu },
  ukulele: { id: 'ukulele', label: 'Ukulélé', bpm: TRACK_BPM.ukulele, build: buildUkulele },
  ambiance: { id: 'ambiance', label: 'Ambiance', bpm: TRACK_BPM.ambiance, build: buildAmbiance }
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
  return tr.build(loopSecondsFor(tr.bpm)); // nombre entier de mesures (AUD-12)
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

/** Variation de vitesse en deçà de laquelle setRate n'émet aucune automation. */
const RATE_EPSILON = 0.01;

/** AUD-21 : appelé à chaque frame par le mode Rythmé — n'empile plus
 *  d'automations : variation négligeable ignorée, automations en attente
 *  annulées (valeur courante figée) avant la nouvelle cible. */
function setRate(rate, { smooth = 0.15 } = {}) {
  if (!Number.isFinite(rate)) return;
  const next = Math.max(0.7, Math.min(1.5, rate));
  const c = ensureCtx();
  if (playback.source && c) {
    if (Math.abs(next - playback.rate) < RATE_EPSILON) return;
    const pr = playback.source.playbackRate;
    const t = c.currentTime;
    try {
      pr.cancelScheduledValues(t);
      pr.setValueAtTime(pr.value, t);
    } catch { /* automation non supportée : la cible suffit */ }
    pr.setTargetAtTime(next, t, smooth);
  }
  playback.rate = next;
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
  resumeIfNeeded(ctx); // AUD-04 : suspended ET interrupted (iOS)
}

/* ---------- Fade de silence (P0 audit §9 / mode Rythmé) ---------- */

let lastMovementAt = 0;
let silenceFadeStarted = false;
const SILENCE_MS = 2000;  // sans mouvement pendant 2s → fade vers zéro
const FADE_OUT_S = 1.5;   // en 1,5s
const FADE_IN_S = 0.5;    // reprise progressive au retour du mouvement

/** Horodatage du dernier cycle réellement observé (ou grâce au démarrage).
 * Une estimation de cadence conservée à l'écran n'est pas un mouvement. */
function markMovement(now = performance.now()) {
  resumeAudioFromMovement(); // restaure aussi le gain après une pause pendant le fade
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
  musicVolume = toVolume(value, DEFAULT_MUSIC_VOLUME);
  if (playback.gain && ctx) {
    playback.gain.gain.setTargetAtTime(0.8 * musicVolume, ctx.currentTime, 0.04);
  }
  return musicVolume;
}

function setEffectsVolume(value) {
  effectsVolume = toVolume(value, DEFAULT_EFFECTS_VOLUME);
  return effectsVolume;
}

/* ---------- Import utilisateur ---------- */

/** Taille max d'un import audio : 50 Mo (P0 audit §13 / §18-9). */
const MAX_AUDIO_BYTES = 50 * 1024 * 1024;
/** AUD-13 / SEC-11 : durée max (6 min) et plafond de la mémoire de décodage
 *  (PCM float32 : durée × sampleRate × canaux × 4 octets). Un fichier
 *  compressé de 50 Mo peut sinon décoder en plusieurs centaines de Mo. */
const MAX_AUDIO_DURATION_SECONDS = 6 * 60;
const MAX_DECODED_BYTES = 120 * 1024 * 1024;
const BYTES_PER_SAMPLE = 4;
const ASSUMED_CHANNELS = 2; // estimation avant décodage (canaux encore inconnus)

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
    throw new Error('La musique est trop longue (maximum 6 minutes)');
  }
}

/** Refuse une piste dont le PCM décodé dépasserait MAX_DECODED_BYTES. */
function validateDecodedSize(duration, sampleRate, channels) {
  if (!Number.isFinite(duration) || !(sampleRate > 0) || !(channels > 0)) return;
  if (duration * sampleRate * channels * BYTES_PER_SAMPLE > MAX_DECODED_BYTES) {
    throw new Error('La musique est trop lourde à décoder sur cet appareil (120 Mo en mémoire au maximum) : choisis un extrait plus court.');
  }
}

async function importUserTrack(file) {
  validateAudioFile(file);
  const probed = await probeAudioDuration(file);
  validateAudioDuration(probed);
  const c = ensureCtx();
  if (!c) return null;
  // Estimation AVANT décodage quand la durée est connue (stéréo supposée).
  validateDecodedSize(probed, c.sampleRate, ASSUMED_CHANNELS);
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
  // Vérification APRÈS décodage (durée inconnue avant, ou estimation fausse) :
  // en cas de refus, le buffer décodé n'est référencé nulle part → libéré.
  validateAudioDuration(buffer.duration);
  validateDecodedSize(buffer.duration, buffer.sampleRate || c.sampleRate,
    buffer.numberOfChannels || ASSUMED_CHANNELS);
  const previous = playback.userTrack;
  playback.userTrack = {
    name: file.name.replace(/\.(mp3|wav|ogg|m4a|webm|mp4|aac|flac)$/i, ''),
    buffer,
    bpm: 100, // §8 : étiquette honnête « BPM estimé » — pas d'analyse réelle en v1
    bpmEstimated: true
  };
  // Piste remplacée : plus aucune référence interne (hors lecture en cours).
  if (previous && playback.buffer === previous.buffer && !playback.playing) playback.buffer = null;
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
