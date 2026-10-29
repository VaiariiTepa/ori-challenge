/* ============================================================
   ORI-CHALLENGE — Test lot F : audio (audit multi-angles)
   Exécution : node tests/test-f-audio.js
   Prouve :
   - AUD-04 : reprise du contexte pour tout état ≠ running/closed (dont
     `interrupted` iOS), rejet de resume() capturé, déverrouillage constaté
     APRÈS résolution de resume() ;
   - AUD-12 : boucles synthétiques = nombre entier de mesures (8 × 4/4) ;
   - AUD-13 / SEC-11 : plafond mémoire de décodage, piste remplacée libérée ;
   - AUD-21 : volume non numérique → défaut (pas de NaN) ; setRate n'empile
     pas d'automation.
   ============================================================ */

let passed = 0, failed = 0;
function assert(name, cond, detail = '') {
  if (cond) { passed++; console.log(`  ✓ ${name}`); }
  else { failed++; console.log(`  ✗ ${name} ${detail}`); }
}

const unhandled = [];
process.on('unhandledRejection', (r) => unhandled.push(String(r)));

/* ---------- Réglages corrompus (volume non numérique) ---------- */
const store = { 'ori-settings': JSON.stringify({ musicVolume: 'abc', effectsVolume: {} }) };
globalThis.localStorage = {
  getItem: (k) => (k in store ? store[k] : null),
  setItem: (k, v) => { store[k] = String(v); },
  removeItem: (k) => { delete store[k]; }
};

/* ---------- Faux AudioContext ---------- */
const ramps = [];
const param = (initial = 0) => ({
  value: initial,
  calls: [],
  setValueAtTime(v, t) { this.calls.push(['set', v, t]); },
  linearRampToValueAtTime(v, t) { this.calls.push(['ramp', v, t]); ramps.push(v); },
  exponentialRampToValueAtTime() {},
  cancelScheduledValues(t) { this.calls.push(['cancel', t]); },
  setTargetAtTime(v, t, c) { this.calls.push(['target', v, t, c]); }
});
const sources = [];
let resumeCalls = 0;
let resumeImpl = () => Promise.resolve();
const ctx = {
  state: 'interrupted',
  currentTime: 0,
  sampleRate: 48000,
  destination: {},
  resume() { resumeCalls++; return resumeImpl(); },
  suspend: () => Promise.resolve(),
  createGain: () => ({ gain: param(0), connect: () => null, disconnect: () => {} }),
  createBuffer: (ch, len, rate) => {
    if (!Number.isInteger(len)) throw new Error(`longueur non entière ${len}`);
    return { getChannelData: () => new Float32Array(len), duration: len / rate, length: len, sampleRate: rate, numberOfChannels: ch };
  },
  createBufferSource: () => {
    const src = {
      buffer: null, loop: false, loopStart: 0, loopEnd: 0,
      playbackRate: param(1),
      start: () => {}, stop: () => {}, connect: () => null, disconnect: () => {}
    };
    sources.push(src);
    return src;
  },
  decodeAudioData: async () => decodeResult,
  createOscillator: () => ({
    type: '', frequency: { value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {} },
    connect: () => null, start: () => {}, stop: () => {}
  }),
  createBiquadFilter: () => ({ type: '', frequency: { value: 0 }, Q: { value: 0 }, connect: () => null })
};
let decodeResult = { duration: 1, sampleRate: 48000, numberOfChannels: 2 };

const winListeners = [];
globalThis.window = {
  AudioContext: function () { return ctx; },
  addEventListener: (type) => { winListeners.push(type); }
};

const audio = await import('../modules/audio.js');
const { ensureCtx, unlockAudio, playTrack, setRate, setMusicVolume, setEffectsVolume, importUserTrack } = audio;

console.log('Test lot F — audio');

/* --- AUD-04 : état interrupted + rejet de resume() --- */
{
  resumeImpl = () => Promise.reject(new Error('refus iOS'));
  let threw = null;
  try { ensureCtx(); } catch (e) { threw = String(e); }
  await new Promise((r) => setTimeout(r, 10));
  assert('ensureCtx ne lève pas', threw === null, threw);
  assert('état interrupted → resume() appelé', resumeCalls >= 1, `resume=${resumeCalls}`);
  assert('rejet de resume() capturé (pas de rejet non géré)', unhandled.length === 0, unhandled.join(' | '));
}

/* --- AUD-04 : déverrouillage constaté après résolution de resume() --- */
{
  ctx.state = 'suspended';
  resumeImpl = () => new Promise((r) => setTimeout(() => { ctx.state = 'running'; r(); }, 5));
  unlockAudio();
  const afterFirst = winListeners.length;
  await new Promise((r) => setTimeout(r, 30));
  unlockAudio();
  assert('unlockAudio : contexte reconnu déverrouillé après resume() → pas de nouveaux écouteurs',
    winListeners.length === afterFirst, `${afterFirst}->${winListeners.length}`);
  assert('rejets toujours gérés', unhandled.length === 0, unhandled.join(' | '));
}

/* --- AUD-21 : volume non numérique → défaut, jamais NaN --- */
{
  ctx.state = 'running';
  ramps.length = 0;
  const ok = playTrack('pahu');
  assert('playTrack réussit', ok === true);
  assert('fondu d’entrée sans NaN (réglage corrompu)', ramps.length > 0 && ramps.every(Number.isFinite),
    JSON.stringify(ramps));
  const mv = setMusicVolume('abc');
  assert('setMusicVolume("abc") → valeur par défaut 0.9', mv === 0.9, `mv=${mv}`);
  const ev = setEffectsVolume(undefined);
  assert('setEffectsVolume(undefined) → valeur par défaut 1', ev === 1, `ev=${ev}`);
  assert('setMusicVolume(0) reste 0 (valeur numérique valide)', setMusicVolume(0) === 0);
  assert('setMusicVolume("0.5") accepte une chaîne numérique', setMusicVolume('0.5') === 0.5);
}

/* --- AUD-21 : setRate n'empile pas d'automation --- */
{
  playTrack('pahu');
  const pr = sources[sources.length - 1].playbackRate;
  pr.calls.length = 0;
  setRate(1.2);
  setRate(1.2);
  setRate(1.2005);
  const targets = pr.calls.filter((c) => c[0] === 'target');
  assert('setRate répété (variation négligeable) → une seule automation', targets.length === 1,
    JSON.stringify(pr.calls));
  const iCancel = pr.calls.findIndex((c) => c[0] === 'cancel');
  const iTarget = pr.calls.findIndex((c) => c[0] === 'target');
  assert('setRate annule les automations en attente avant la nouvelle cible', iCancel >= 0 && iCancel < iTarget,
    JSON.stringify(pr.calls));
  setRate(1.4);
  assert('setRate avec vraie variation → nouvelle cible', pr.calls.filter((c) => c[0] === 'target').length === 2);
}

/* --- AUD-12 : boucles = nombre entier de mesures --- */
{
  const expected = { pahu: [120, 16], ukulele: [100, 19.2], ambiance: [80, 24] };
  for (const [id, [bpm, secs]] of Object.entries(expected)) {
    playTrack(id);
    const buf = sources[sources.length - 1].buffer;
    const bars = (buf.duration * bpm) / 60 / 4;
    assert(`${id} : durée ${secs} s`, Math.abs(buf.duration - secs) < 1e-9, `duration=${buf.duration}`);
    assert(`${id} : nombre entier de mesures 4/4`, Math.abs(bars - Math.round(bars)) < 1e-9, `mesures=${bars}`);
  }
}

/* --- AUD-13 / SEC-11 : plafond de décodage --- */
{
  const file = (name = 'a.mp3') => ({ size: 1024, name, type: 'audio/mpeg', arrayBuffer: async () => new ArrayBuffer(8) });
  decodeResult = { duration: 300, sampleRate: 48000, numberOfChannels: 2 }; // 115,2 Mo
  let t1 = null, err = null;
  try { t1 = await importUserTrack(file('ok.mp3')); } catch (e) { err = e.message; }
  assert('300 s stéréo 48 kHz (115 Mo décodés) acceptée', !!t1, err);

  decodeResult = { duration: 340, sampleRate: 48000, numberOfChannels: 2 }; // 130,6 Mo
  err = null;
  try { await importUserTrack(file('lourd.mp3')); } catch (e) { err = e.message; }
  assert('340 s stéréo 48 kHz (> 120 Mo décodés) refusée', !!err && /trop/i.test(err), err);

  decodeResult = { duration: 400, sampleRate: 48000, numberOfChannels: 1 }; // mono, > 6 min
  err = null;
  try { await importUserTrack(file('long.mp3')); } catch (e) { err = e.message; }
  assert('400 s mono (> 6 min) refusée', !!err && /trop/i.test(err), err);

  // La piste précédente reste active après un refus
  ctx.state = 'running';
  assert('après refus, la piste précédente reste jouable', playTrack('user') === true);

  // Remplacement : la nouvelle piste remplace l'ancienne
  decodeResult = { duration: 10, sampleRate: 48000, numberOfChannels: 2 };
  const t2 = await importUserTrack(file('nouvelle.mp3'));
  playTrack('user');
  assert('piste remplacée : la lecture utilise la nouvelle', sources[sources.length - 1].buffer === t2.buffer
    && t2.buffer !== t1.buffer);
}

assert('aucun rejet non géré au total', unhandled.length === 0, unhandled.join(' | '));

console.log(`\nRÉSULTAT : ${passed} OK, ${failed} FAIL`);
if (failed) process.exit(1);
