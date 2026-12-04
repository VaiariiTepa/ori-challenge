/* ============================================================
   ORI-CHALLENGE — Banc de test synthétique du Counter (REVUE-LOGIQUE P1-3/P2-4)
   Exécution : node tests/test-counter-synth.js

   Pourquoi : en 2026-08-31, les 2 940 lignes de tests validaient tout
   l'appareillage AUTOUR du comptage (scheduler, worker, transform, calibration
   statistique, stockage) et AUCUNE ne validait le comptage lui-même. Le
   Counter est pourtant une classe pure (pas de DOM, pas de caméra, pas de
   MediaPipe) : on peut le tester ici, sans appareil.

   Ce que ce banc tranche :
   - P1-3 (double comptage) : le mix `0.72·A + 0.28·B` porte l'harmonique 2 à
     ~39 % quand b = a. On balaie l'amplitude relative b/a et la phase φ pour
     vérifier qu'une rotation n'est jamais comptée deux fois.
   - P2-4 (fenêtre de démarrage aveugle) : p2p est calculé sur une fenêtre de
     1800 ms — on mesure le délai du premier comptage et on borne le total.
   - Cohérence des profils de vitesse (standard/rapide/turbo) sur 1–6 Hz.

   Protocole : signal synthétique A(t) = a·sin(2πft) + B(t) = b·sin(4πft+φ)
   poussé dans push() à 24 Hz (la cadence du PoseScheduler). Une rotation =
   une période de A. Deux précautions méthodologiques :

   1. NORMALISATION DU STIMULUS. Le filtrage atténue la fondamentale avec un
      gain qui dépend de la fréquence. Le compteur compare des
      quantités FILTRÉES (calAmp vient des cycles de calibration, mesurés après
      filtrage) : il est insensible à ce gain, un banc naïf ne l'est pas. Chaque
      scénario mesure donc d'abord le gain à la fréquence visée, puis met
      l'amplitude crue à l'échelle pour que le p2p FILTRÉ vale TARGET_P2P.
      On teste la logique de comptage, pas le gain des filtres. Le complément
      test-motor-v2.js utilise une amplitude brute constante : calibration
      lente puis accélération, sans renormalisation qui cacherait ce défaut.
   2. CALIBRATION FIDÈLE. Comme dans l'app : phase learning (boucle de
      calibration) → amplitude médiane des cycles → setCalibration → reset →
      phase run. Jamais de calAmp posé à la main sur l'amplitude brute.
   ============================================================ */

let passed = 0;
let failed = 0;
function assert(name, condition, detail = '') {
  if (condition) { passed++; console.log(`  ✓ ${name}`); }
  else { failed++; console.log(`  ✗ ${name} ${detail}`); }
}

globalThis.document = {
  createElement: () => ({}),
  addEventListener: () => {},
  querySelector: () => null,
  querySelectorAll: () => []
};
globalThis.window = { addEventListener: () => {} };

const { Counter, speedProfiles } = await import('../modules/modes.js');

const HZ = 24;            // cadence du PoseScheduler (24 Hz)
const A0 = 0.04;          // amplitude crête de la sonde de gain
const TARGET_P2P = 0.06;  // p2p filtré visé (> minAmp learning 0.025, < clamp 0.16)
const DUR_S = 12;         // durée du run de chaque scénario

/**
 * Mesure le gain filtre→p2p à la fréquence f : le pipeline (OneEuro → moyenne
 * 550 ms → lowpass 12 Hz) est linéaire en amplitude, donc un passage de sonde
 * à A0 suffit pour mettre n'importe quel stimulus à l'échelle.
 */
function probeFilteredP2p(f) {
  const c = new Counter();
  const dtMs = 1000 / HZ;
  const w = 2 * Math.PI * f;
  let hi = -1e9, lo = 1e9;
  for (let i = 0; i < 4 * HZ; i++) {
    const t = i * dtMs;
    const res = c.push(t, A0 * Math.sin(w * (t / 1000)), 0, 0.9, false);
    if (t > 1500) { hi = Math.max(hi, res.v); lo = Math.min(lo, res.v); }
  }
  return hi - lo;
}

/**
 * Scénario complet, fidèle au flux applicatif :
 * 1. normalisation du stimulus au p2p filtré TARGET_P2P ;
 * 2. phase calibration (learning=true) → médiane des cycles → setCalibration ;
 * 3. reset (conserve calAmp) puis phase run → count / firstHitAt / rejets.
 */
function runSynth({ f, r = 0, phi = 0, profile = 'standard', durationS = DUR_S, learning = false }) {
  const dtMs = 1000 / HZ;
  const w = 2 * Math.PI * f;
  const gain = probeFilteredP2p(f);
  const amp = A0 * (TARGET_P2P / Math.max(gain, 1e-6));
  const sample = (tSec) => {
    const sa = amp * Math.sin(w * tSec);
    const sb = r * amp * Math.sin(2 * w * tSec + phi);
    return [sa, sb];
  };

  const c = new Counter();
  c.speed = profile;

  // Phase 1 — calibration : assez de cycles pour une médiane stable.
  const calS = f < 2 ? 7 : 4;
  for (let i = 0; i < calS * HZ; i++) {
    const t = i * dtMs;
    const [sa, sb] = sample(t / 1000);
    c.push(t, sa, sb, 0.9, true);
  }
  const calCycles = c.cycles.length;
  const amps = c.cycles.map((x) => x.amp).sort((a, b) => a - b);
  const median = amps.length ? amps[Math.floor(amps.length / 2)] : 0;
  c.setCalibration(median);
  c.reset(); // conserve calAmp, remet cycles + rejets + fenêtres

  // Phase 2 — run (premier comptage mesuré relativement au début du run).
  let firstHitAt = null;
  const t0 = calS * 1000;
  for (let i = 0; i < durationS * HZ; i++) {
    const t = t0 + i * dtMs;
    const [sa, sb] = sample(t / 1000);
    const res = c.push(t, sa, sb, 0.9, learning);
    if (res.hit && firstHitAt === null) firstHitAt = t - t0;
  }
  return { count: c.count, firstHitAt, metrics: c.metrics(t0 + durationS * 1000), calCycles, calAmp: c.calAmp, gain };
}

/* ---------- 1. Signal pur (r = 0) : le comptage suit la fréquence ---------- */

console.log('\n1) Signal pur — balayage f 1→6 Hz, profil standard');
for (const f of [1, 2, 3, 4, 5, 6]) {
  const { count } = runSynth({ f });
  const expected = Math.round(DUR_S * f);
  const tolDown = Math.max(2, Math.round(expected * 0.2));
  assert(
    `f = ${f} Hz → ${count} tours (attendu ≈ ${expected})`,
    count <= expected + 1 && count >= expected - tolDown,
    `écart = ${count - expected}`
  );
}

/* ---------- 2. P1-3 : harmonique 2 — JAMAIS plus d'un tour par rotation ---------- */

console.log('\n2) Mix harmonique (P1-3) — b/a ∈ {0.5, 1, 1.5}, φ ∈ {0, π/2, π, 3π/2}, f = 3 Hz');
let doubleCounts = 0;
let configs = 0;
for (const r of [0.5, 1.0, 1.5]) {
  for (const phi of [0, Math.PI / 2, Math.PI, 3 * Math.PI / 2]) {
    const { count } = runSynth({ f: 3, r, phi });
    configs++;
    // Tolérance haute stricte : un seul tour de plus que la physique est déjà
    // limite ; deux = double comptage avéré du mix 0.72/0.28.
    if (count > DUR_S * 3 + 1) doubleCounts++;
  }
}
assert(`${configs} configurations harmoniques → 0 double comptage`, doubleCounts === 0,
  `${doubleCounts} configuration(s) au-dessus de la limite physique`);
// Cas le plus défavorable détaillé (b = a → harmonique à ~39 %, φ = 0) :
{
  const { count } = runSynth({ f: 3, r: 1.0, phi: 0 });
  const expected = Math.round(DUR_S * 3);
  assert(`harmonique ~39 % (b=a, φ=0) → ${count} ≈ ${expected} (pas de sous-comptage massif)`,
    count <= expected + 1 && count >= expected - Math.max(2, Math.round(expected * 0.2)),
    `écart = ${count - expected}`);
}

/* ---------- 3. Profils de vitesse : cohérence standard/rapide/turbo ---------- */

console.log('\n3) Profils de vitesse (harmonique pleine, b = a)');
{
  const cases = [
    { profile: 'standard', f: 2 },
    { profile: 'rapide',   f: 4 },
    { profile: 'turbo',    f: 6 }
  ];
  for (const { profile, f } of cases) {
    const { count } = runSynth({ f, r: 1.0, profile });
    const expected = Math.round(DUR_S * f);
    const tolDown = Math.max(2, Math.round(expected * 0.2));
    assert(`${profile} (${f} Hz, minInterval ${speedProfiles[profile].minInterval} ms) → ${count} ≈ ${expected}`,
      count <= expected + 1 && count >= expected - tolDown,
      `écart = ${count - expected}`);
  }
}

/* ---------- 4. P2-4 : fenêtre de démarrage — mesurée puis bornée ---------- */

console.log('\n4) Fenêtre de démarrage (P2-4)');
{
  const { count, firstHitAt } = runSynth({ f: 3, r: 1.0 });
  // La fenêtre p2p de 1800 ms est vide au premier tick : aucun comptage
  // instantané n'est possible. On exige un premier comptage mesuré (> 0 ms)
  // et on borne le délai : le compteur ne doit pas rester muet plus d'une
  // fenêtre p2p + une période + une marge d'échantillonnage.
  const upperBound = 1800 + 1000 / 3 + 250;
  assert(`premier comptage à ${firstHitAt?.toFixed(0)} ms (0 < t ≤ ${upperBound.toFixed(0)} ms)`,
    firstHitAt > 0 && firstHitAt <= upperBound,
    `firstHitAt = ${firstHitAt}`);
  assert(`total sur 12 s ≈ 36 malgré la fenêtre de démarrage (${count})`,
    count <= 37 && count >= Math.round(36 * 0.8), `count = ${count}`);
}

/* ---------- 5. Mode learning (calibration) : assez de cycles, pas de bruit ---------- */

console.log('\n5) Mode learning (calibration, seuil adaptatif p2p·0.22)');
{
  const { count, metrics } = runSynth({ f: 2, r: 0.5, durationS: 3, learning: true });
  // 3 s à 2 Hz = 6 rotations ; la calibration exige ≥ 3 mouvements acceptés.
  assert(`learning 3 s à 2 Hz → ${count} cycles (≥ 3 requis par la calibration, ≤ 7)`,
    count >= 3 && count <= 7, `count = ${count}`);
  assert('metrics() expose les rejets (P1-2)',
    metrics.rejected && Number.isInteger(metrics.rejected.amplitude) && Number.isInteger(metrics.rejected.interval),
    JSON.stringify(metrics.rejected));
}

/* ---------- 6. Hygiène : rejets mesurés + reset() remet tout à zéro ---------- */

console.log('\n6) Hygiène rejets + reset()');
{
  const dtMs = 1000 / HZ;
  const f = 3;
  const w = 2 * Math.PI * f;
  // Scénario du rejet « amplitude », calé empiriquement (voir balayage du
  // banc) : à 47 % de l'amplitude calibrée, le p2p filtré reste sous minAmp
  // (0.52·calAmp) → JAMAIS compté ; mais le pic dépasse le seuil adaptatif
  // (0.22·calAmp) → l'hystérésis s'arme et chaque franchissement est mesuré
  // comme rejet « amplitude ». (La fenêtre utile est étroite : en dessous,
  // l'hystérésis ne s'arme pas ; au-dessus de ~50 %, le p2p franchit minAmp
  // par endroits et quelques tours passent — c'est la frontière réelle du
  // compteur, documentée ici plutôt que cachée.)
  const c = new Counter();
  c.speed = 'standard';
  // Normalisation : même méthode que runSynth — on vise un p2p filtré de
  // TARGET_P2P pour que la calibration collecte des cycles.
  const gain = probeFilteredP2p(f);
  const amp = A0 * (TARGET_P2P / Math.max(gain, 1e-6));
  for (let i = 0; i < 4 * HZ; i++) {
    const t = i * dtMs;
    c.push(t, amp * Math.sin(w * (t / 1000)), 0, 0.9, true);
  }
  const amps = c.cycles.map((x) => x.amp).sort((a, b) => a - b);
  assert('la calibration collecte des cycles (pré-requis du scénario)', amps.length >= 3, `cycles = ${amps.length}`);
  c.setCalibration(amps[Math.floor(amps.length / 2)]);
  c.reset();
  for (let i = 0; i < 4 * HZ; i++) {
    const t = i * dtMs;
    c.push(t, 0.47 * amp * Math.sin(w * (t / 1000)), 0, 0.9, false);
  }
  assert(`signal à 47 % de l'amplitude calibrée → 0 tour, rejets amplitude mesurés (${c.rejected.amplitude})`,
    c.rejected.amplitude > 0 && c.count === 0,
    `rejected=${JSON.stringify(c.rejected)} count=${c.count}`);
  c.reset();
  assert('reset() → rejets et cycles remis à zéro',
    c.rejected.amplitude === 0 && c.rejected.interval === 0 && c.count === 0,
    JSON.stringify(c.rejected));
}

console.log(`\nRÉSULTAT : ${passed} OK, ${failed} FAIL`);
if (failed) process.exit(1);



