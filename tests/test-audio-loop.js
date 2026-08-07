/* ============================================================
   ORI-CHALLENGE — Test du bouclage audio sur passage (P0 §5.8)
   Exécution : node tests/test-audio-loop.js
   Vérifie que playTrack affecte réellement source.loopStart /
   source.loopEnd (sinon la boucle repartait du début du buffer
   entier), que la plage est validée (0 <= start < end <= durée)
   et le mapping cadence → rate/BPM borné.
   ============================================================ */

let passed = 0, failed = 0;
function assert(name, cond, detail = '') {
  if (cond) { passed++; console.log(`  ✓ ${name}`); }
  else { failed++; console.log(`  ✗ ${name} ${detail}`); }
}

/* ---------- Faux AudioContext partagé (audio.js mémorise son instance) ---------- */

const sources = [];
const gain = () => ({
  gain: {
    value: 0,
    setValueAtTime() {}, linearRampToValueAtTime() {},
    exponentialRampToValueAtTime() {}, cancelScheduledValues() {},
    setTargetAtTime() {}
  },
  connect: () => null,
  disconnect: () => {}
});
const ctx = {
  state: 'running',
  currentTime: 0,
  sampleRate: 48000,
  destination: {},
  resume: () => Promise.resolve(),
  createGain: gain,
  createBuffer: (ch, len, rate) => ({ getChannelData: () => new Float32Array(len), duration: len / rate }),
  createBufferSource: () => {
    const src = {
      buffer: null, loop: false, loopStart: 0, loopEnd: 0,
      playbackRate: { value: 1, setTargetAtTime() {} },
      start: () => {}, stop: () => {},
      connect: () => null, disconnect: () => {}
    };
    sources.push(src);
    return src;
  },
  createOscillator: () => ({
    type: '', frequency: { value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {} },
    connect: () => null, start: () => {}, stop: () => {}
  }),
  createBiquadFilter: () => ({ type: '', frequency: { value: 0 }, connect: () => null })
};
globalThis.window = { AudioContext: function () { return ctx; } };

const lastSource = () => sources[sources.length - 1];

const { playTrack, stopPlayback, setRate, cadenceToRate, rateToBpm } =
  await import('../modules/audio.js');

console.log('Test audio — boucle sur passage (P0 §5.8) et mapping cadence');

{
  const ok = playTrack('pahu', { start: 2, end: 6, rate: 1 });
  const src = lastSource();
  assert('playTrack réussit', ok === true);
  assert('loop activé', src.loop === true);
  assert('source.loopStart = 2 (P0 §5.8)', src.loopStart === 2, `loopStart=${src.loopStart}`);
  assert('source.loopEnd = 6 (P0 §5.8)', src.loopEnd === 6, `loopEnd=${src.loopEnd}`);
}

{
  // end > durée du buffer (16s) → clampé à la durée
  playTrack('pahu', { start: 10, end: 30 });
  const src = lastSource();
  assert('end clampé à la durée', src.loopEnd === 16, `loopEnd=${src.loopEnd}`);
  assert('start conservé', src.loopStart === 10);
}

{
  // start >= end (plage invalide) → repli boucle complète, pas de boucle corrompue
  playTrack('pahu', { start: 8, end: 4 });
  const src = lastSource();
  assert('plage invalide → repli 0..durée', src.loopStart === 0 && src.loopEnd === 16,
    `loopStart=${src.loopStart} loopEnd=${src.loopEnd}`);
}

{
  // start négatif → clampé à 0
  playTrack('pahu', { start: -3, end: 5 });
  const src = lastSource();
  assert('start négatif clampé à 0', src.loopStart === 0 && src.loopEnd === 5,
    `loopStart=${src.loopStart}`);
}

{
  // end absent → boucle jusqu'à la fin du buffer
  playTrack('pahu', { start: 3 });
  const src = lastSource();
  assert('end absent → durée complète', src.loopStart === 3 && src.loopEnd === 16,
    `loopStart=${src.loopStart} loopEnd=${src.loopEnd}`);
}

{
  // Track inexistant → échec propre, pas de throw
  const before = sources.length;
  const ok = playTrack('inexistant');
  assert('track inconnu → false sans throw', ok === false);
  assert('aucune source créée pour un track inconnu', sources.length === before, `sources=${sources.length}`);
}

{
  playTrack('pahu', { start: 0, end: 4 });
  const src = lastSource();
  let stops = 0;
  src.stop = () => { stops++; };
  stopPlayback();
  stopPlayback(); // 2e appel : source déjà détruite → ne re-stop pas
  assert('stopPlayback appelle source.stop une fois', stops === 1, `stops=${stops}`);
}

/* ---------- Mapping cadence → rate / BPM ---------- */

assert('cadence 1 → 0.7×', cadenceToRate(1) === 0.7, `rate=${cadenceToRate(1)}`);
assert('cadence 2 → 0.85×', Math.abs(cadenceToRate(2) - 0.85) < 1e-9, `rate=${cadenceToRate(2)}`);
assert('cadence 3 → 1.0×', cadenceToRate(3) === 1.0, `rate=${cadenceToRate(3)}`);
assert('cadence 5 → 1.5×', cadenceToRate(5) === 1.5, `rate=${cadenceToRate(5)}`);
assert('cadence 20 → plafonné 1.5×', cadenceToRate(20) === 1.5, `rate=${cadenceToRate(20)}`);
assert('rateToBpm arrondit', rateToBpm(120, 1.25) === 150, `bpm=${rateToBpm(120, 1.25)}`);
assert('rateToBpm 80×0.7 = 56', rateToBpm(80, 0.7) === 56, `bpm=${rateToBpm(80, 0.7)}`);

{
  playTrack('pahu', { start: 0, end: 4 });
  const src = lastSource();
  const calls = [];
  src.playbackRate.setTargetAtTime = (v) => calls.push(v);
  setRate(0.5);  // sous le plancher → clamp 0.7
  setRate(2.0);  // au-dessus du plafond → clamp 1.5
  setRate(1.2);  // valide → conservé
  assert('setRate 0.5 clampé à 0.7', calls[0] === 0.7, `rate=${calls[0]}`);
  assert('setRate 2.0 clampé à 1.5', calls[1] === 1.5, `rate=${calls[1]}`);
  assert('setRate 1.2 conservé', calls[2] === 1.2, `rate=${calls[2]}`);
}

console.log(`\nRÉSULTAT : ${passed} OK, ${failed} FAIL`);
if (failed) process.exit(1);
