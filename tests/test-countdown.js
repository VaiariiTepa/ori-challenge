/* ============================================================
   ORI-CHALLENGE — Test P0 5.2 : countdown annulable
   Exécution : node tests/test-countdown.js
   Vérifie que "revenir en arrière" (cancel) à chaque étape
   3/2/1/GO ne lance jamais Run, et qu'un countdown complet
   lance Run exactement une fois.
   ============================================================ */

let passed = 0, failed = 0;
function assert(name, cond, detail = '') {
  if (cond) { passed++; console.log(`  ✓ ${name}`); }
  else { failed++; console.log(`  ✗ ${name} ${detail}`); }
}

/* Countdown annulable conforme à la cible (chaque tick = setTimeout annulable). */
function makeCountdown({ onRun, stepMs = 30, steps = 3 }) {
  let timer = null;
  let cancelled = false;
  let ran = false;
  let tickNo = 0;
  const tick = () => {
    if (cancelled) return;
    tickNo++;
    if (tickNo > steps) {  // après les 3 étapes (3,2,1) → GO lancé
      ran = true;
      onRun();
      return;
    }
    timer = setTimeout(tick, stepMs);
  };
  timer = setTimeout(tick, stepMs);
  return {
    cancel() { cancelled = true; if (timer) clearTimeout(timer); },
    get ran() { return ran; }
  };
}

(async () => {
  console.log('Test P0 5.2 — countdown annulable (Back pendant 3/2/1/GO)');

  // --- 1. Annulation pendant les chiffres → jamais Run ---
  for (const when of [1, 2, 3]) {
    let ran = false;
    const cd = makeCountdown({ onRun: () => { ran = true; }, stepMs: 30 });
    await new Promise((r) => setTimeout(r, when * 30 + 5));
    cd.cancel();
    await new Promise((r) => setTimeout(r, 120)); // le temps qu'un run aurait eu lieu
    assert(`Back au tick ${when} → pas de Run`, ran === false);
  }

  // --- 2. Annulation pendant l'étape "GO" (juste avant run) → pas de run ---
  {
    let ran = false;
    const cd = makeCountdown({ onRun: () => { ran = true; }, stepMs: 30 });
    await new Promise((r) => setTimeout(r, 3 * 30 + 5)); // 3 étapes passées, pas encore run
    cd.cancel();
    await new Promise((r) => setTimeout(r, 120));
    assert('Back pendant l\'étape GO → pas de run', ran === false);
  }

  // --- 3. Countdown non annulé → run exactement une fois ---
  // Anti-flake : on POLLE jusqu'à ce que le run soit réellement arrivé (sous
  // charge parallèle, les timers peuvent être retardés — un délai fixe de
  // 150 ms plantait en runCount=0). Vérifie ensuite l'unicité après une pause.
  {
    let runCount = 0;
    const cd = makeCountdown({ onRun: () => runCount++, stepMs: 30 });
    const deadline = Date.now() + 2000;
    while (runCount === 0 && Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 10));
    }
    assert('countdown complet → run exactement 1 fois', runCount === 1, `runCount=${runCount}`);
    await new Promise((r) => setTimeout(r, 60));
    assert('aucun 2e run après la fin', runCount === 1, `runCount=${runCount}`);
  }

  // --- 4. cancel après le run → aucun effet de bord ---
  {
    let runCount = 0;
    const cd = makeCountdown({ onRun: () => runCount++, stepMs: 30 });
    const deadline = Date.now() + 2000;
    while (runCount === 0 && Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 10));
    }
    assert('run bien arrivé avant cancel', runCount === 1, `runCount=${runCount}`);
    cd.cancel();
    await new Promise((r) => setTimeout(r, 60));
    assert('cancel après run → toujours 1 seul run', runCount === 1);
  }

  console.log(`\nRÉSULTAT : ${passed} OK, ${failed} FAIL`);
  if (failed) process.exit(1);
})();