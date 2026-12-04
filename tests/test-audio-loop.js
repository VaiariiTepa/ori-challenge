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
const createdGains = [];
const gain = () => {
  const g = {
    gain: {
      value: 0,
      setValueAtTime() {}, linearRampToValueAtTime() {},
      exponentialRampToValueAtTime() {}, cancelScheduledValues() {},
      setTargetAtTime() {}
    },
    connect: () => null,
    disconnect: () => {}
  };
  createdGains.push(g); // gains[0] = masterGain (créé au 1er ensureCtx)
  return g;
};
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
  decodeAudioData: async () => ({ duration: 1 }),
  createOscillator: () => ({
    type: '', frequency: { value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {} },
    connect: () => null, start: () => {}, stop: () => {}
  }),
  createBiquadFilter: () => ({ type: '', frequency: { value: 0 }, connect: () => null }),
  createMediaStreamDestination: () => ({ stream: { getAudioTracks: () => [{}] } })
};
globalThis.window = { AudioContext: function () { return ctx; } };

const lastSource = () => sources[sources.length - 1];

const {
  playTrack, stopPlayback, setRate, cadenceToRate, rateToBpm, ensureCtx,
  importUserTrack, validateAudioDuration, createAudioCapture,
  markMovement, updateSilenceFade, resumeAudioFromMovement
} = await import('../modules/audio.js');

console.log('Test audio — boucle sur passage (P0 §5.8) et mapping cadence');

// AUD-13 / SEC-11 (lot F) : plafond abaissé volontairement de 10 à 6 minutes.
assert('durée audio de 6 min acceptée', (() => { try { validateAudioDuration(360); return true; } catch { return false; } })());
assert('durée audio de plus de 6 min rejetée', (() => { try { validateAudioDuration(361); return false; } catch { return true; } })());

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

/* ---------- P0 §18-9 : validation du fichier audio importé ---------- */

console.log('Test audio — import fichier (P0) + capture replay + fade silence');

{
  let err = null;
  try { await importUserTrack(null); } catch (e) { err = e.message; }
  assert('fichier null rejeté', err === 'Aucun fichier sélectionné', err);
  try { await importUserTrack({ size: 0, name: 'a.mp3', type: 'audio/mpeg' }); } catch (e) { err = e.message; }
  assert('fichier vide rejeté', err === 'Fichier vide', err);
  try { await importUserTrack({ size: 51 * 1024 * 1024, name: 'a.mp3', type: 'audio/mpeg' }); } catch (e) { err = e.message; }
  assert('>50 Mo rejeté (message clair)', !!err && err.includes('trop volumineux'), err);
  assert('mp3 valide accepté', Boolean(await importUserTrack({ size: 1024, name: 'chanson.mp3', type: 'audio/mpeg', arrayBuffer: async () => new ArrayBuffer(8) })));
  try { await importUserTrack({ size: 1024, name: 'a.html', type: 'text/html' }); } catch (e) { err = e.message; }
  assert('MIME text/html rejeté', err === 'Format audio non supporté', err);
  try { await importUserTrack({ size: 1024, name: 'a.txt', type: 'audio/mpeg' }); } catch (e) { err = e.message; }
  assert('extension inconnue rejetée', !!err && err.includes('Extension'), err);
  assert('type vide + extension .wav accepté', Boolean(await importUserTrack({ size: 1024, name: 'a.wav', type: '', arrayBuffer: async () => new ArrayBuffer(8) })));
  for (const [name, type] of [['a.m4a', 'audio/mp4'], ['a.webm', 'audio/webm'], ['a.aac', 'audio/aac'], ['a.flac', 'audio/flac']]) {
    assert(`${name} accepté avant décodage`, Boolean(await importUserTrack({ size: 1024, name, type, arrayBuffer: async () => new ArrayBuffer(8) })));
  }
}

/* ---------- P0 §18-7 : capture audio pour le replay ---------- */

{
  const cap1 = createAudioCapture();
  assert('capture retourne un flux si createMediaStreamDestination existe', cap1 !== null && typeof cap1.getAudioTracks === 'function', String(cap1));
  const createDestination = ctx.createMediaStreamDestination;
  delete ctx.createMediaStreamDestination;
  stopPlayback();
  const noSupport = createAudioCapture();
  assert('capture = null sans support audio destination', noSupport === null, String(noSupport));
  ctx.createMediaStreamDestination = createDestination;
  const cap2 = createAudioCapture();
  assert('capture retourne un flux (avec support)', cap2 !== null && typeof cap2.getAudioTracks === 'function');
  const cap3 = createAudioCapture();
  assert('capture singleton (même flux)', cap3 === cap2);
  stopPlayback();
  assert('arrêt capture via stopPlayback sans throw', true);
  const cap4 = createAudioCapture();
  assert('capture recréable après stop', cap4 !== null);
}

/* ---------- P0 audit §9 : fade de silence Rythmé ---------- */

{
  ensureCtx(); // garantit masterGain existant (créé au 1er ensureCtx)
  const mg = createdGains[0];
  const calls = [];
  mg.gain.cancelScheduledValues = (t) => calls.push(['cancel', t]);
  mg.gain.setValueAtTime = (v, t) => calls.push(['set', v, t]);
  mg.gain.linearRampToValueAtTime = (v, t) => calls.push(['ramp', v, t]);
  const now = performance.now();
  markMovement(now);
  updateSilenceFade(now + 500);   // mouvement récent → pas de fade
  assert('pas de fade si mouvement < 2s', !calls.some((c) => c[0] === 'ramp' && c[1] === 0));
  updateSilenceFade(now + 3000);  // silence 3s → fade vers zéro en 1,5s
  assert('fade vers zéro après 2s de silence', calls.some((c) => c[0] === 'ramp' && c[1] === 0), JSON.stringify(calls));
  const afterFade = calls.length;
  updateSilenceFade(now + 3100);  // déjà en fade → aucun re-déclenchement
  assert('fade déclenché une seule fois', calls.length === afterFade, `calls=${calls.length}`);
  resumeAudioFromMovement();      // reprise au retour du mouvement → 1 (P0-02 : 0.9 hardcodé corrigé)
  assert('reprise rampe vers 1', calls.some((c) => c[0] === 'ramp' && c[1] === 1), JSON.stringify(calls));
  const afterResume = calls.length;
  markMovement(now + 3200);       // mouvement à nouveau
  updateSilenceFade(now + 3400);  // 200ms après mouvement → pas de fade
  assert('plus de fade après retour du mouvement', calls.length === afterResume, `calls=${calls.length}`);
  updateSilenceFade(now + 6000);
  const fadedAgain = calls.length;
  markMovement(now + 6100); // fenêtre de grâce après reprise de session
  assert('reprise après fade : marquer le mouvement restaure aussi le gain', calls.slice(fadedAgain).some((c) => c[0] === 'ramp' && c[1] === 1));
}

console.log(`\nRÉSULTAT : ${passed} OK, ${failed} FAIL`);
if (failed) process.exit(1);
