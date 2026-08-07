/* ============================================================
   ORI-CHALLENGE — Test du pattern de finalisation unique (P1.D)
   Exécution : node tests/test-finish-once.js
   Vérifie le cycle de vie running/finishing : la fin automatique,
   le bouton Stop et Back convergent vers UNE seule finalisation.
   ============================================================ */

let passed = 0, failed = 0;
function assert(name, cond, detail = '') {
  if (cond) { passed++; console.log(`  ✓ ${name}`); }
  else { failed++; console.log(`  ✗ ${name} ${detail}`); }
}

function makeSession() {
  const s = {
    running: false,
    finishing: false,
    finishPromise: null,
    scheduled: 0,
    tickCount: 0,
    finishCount: 0,
    scheduledFrame: null,
    saves: 0
  };
  s.tick = function () {
    if (!s.running) return;
    s.tickCount++;
    if (s.tickCount >= 10) s.requestFinish(); // fin automatique (durée écoulée)
  };
  s.step = function () {
    if (!s.running) return;
    s.tick();
    if (!s.running) return; // la fin a coupé running → ne reprogramme PAS
    s.scheduled++;
    s.scheduledFrame = setTimeout(() => { s.scheduledFrame = null; s.step(); }, 1);
  };
  s.requestFinish = function () {
    if (s.finishing) return s.finishPromise;
    s.finishing = true;
    s.running = false;
    if (s.scheduledFrame) { clearTimeout(s.scheduledFrame); s.scheduledFrame = null; }
    s.finishPromise = Promise.resolve().then(() => { s.finishCount++; s.saves++; return s.finishCount; });
    return s.finishPromise;
  };
  s.stop = function () { return s.requestFinish(); };
  s.start = function () { s.running = true; s.step(); };
  return s;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  console.log('Test finalisation unique — expiration du timer et Stop simultanés');

  // --- 1. Fin automatique : une seule finalisation, boucle arrêtée ---
  {
    const s = makeSession();
    s.running = true;
    // Boucle déterministe : dépasse le seuil de fin (tickCount>=10)
    for (let i = 0; i < 15; i++) { s.tick(); }
    // Les compteurs sont incrémentés dans une promesse (microtask) → on vide la queue
    await Promise.resolve();
    assert('fin auto : une seule finalisation', s.finishCount === 1, `finish=${s.finishCount} ticks=${s.tickCount}`);
    assert('running coupé après fin', s.running === false);
    const scheduledAfter = s.scheduled;
    s.step(); // appel extra après la fin → ne doit rien ajouter
    assert('plus aucune frame reprogrammée après fin', s.scheduled === scheduledAfter, `scheduled=${s.scheduled}`);
  }

  // --- 2. Stop double → 1 seule ---
  {
    const s = makeSession();
    s.start();
    await sleep(15);
    const p1 = s.stop();
    const p2 = s.stop();
    await Promise.all([p1, p2]);
    assert('Stop double → 1 finalisation', s.finishCount === 1, `finish=${s.finishCount}`);
    assert('stop() retourne la même promesse', p1 === p2);
  }

  // --- 3. Course timer/Stop → 1 seule + 1 sauvegarde ---
  {
    const s = makeSession();
    s.start();
    await sleep(25);
    s.requestFinish(); // fin auto
    s.stop();          // Stop dans la même microtâche
    await sleep(5);
    assert('course timer/Stop → 1 finalisation', s.finishCount === 1, `finish=${s.finishCount}`);
    assert('1 seule sauvegarde', s.saves === 1, `saves=${s.saves}`);
  }

  // --- 4. Idempotence sur déjà terminé ---
  {
    const s = makeSession();
    s.requestFinish();
    s.requestFinish();
    await sleep(5);
    assert('finish idempotente (1)', s.saves === 1, `saves=${s.saves}`);
  }

  console.log(`\nRÉSULTAT : ${passed} OK, ${failed} FAIL`);
  if (failed) process.exit(1);
})();