/* ============================================================
   ORI-CHALLENGE — Test LOT D : logique pure des flux de session
   Exécution : node tests/test-d-session-logic.js
   Couvre : MOD-07 (défi du jour), MOD-08 (bonus de centaine),
   MOD-18 (horloge monotone, recommandation sans unités mêlées),
   DAT-18 (retour de partage), I4/DAT-01/MOD-06/DAT-09 (ordre de
   finalisation d'une session).
   ============================================================ */

let passed = 0, failed = 0;
function assert(name, cond, detail = '') {
  if (cond) { passed++; console.log(`  ✓ ${name}`); }
  else { failed++; console.log(`  ✗ ${name} ${detail}`); }
}

const L = await import('../modules/session-logic.js');

console.log('Test LOT D — logique pure des sessions');

/* ---------- MOD-07 : défi du jour ---------- */
{
  const a = L.dailyTarget('2026-10-29');
  const b = L.dailyTarget('2026-10-29');
  const c = L.dailyTarget('2026-10-30');
  assert('cible stable pour une même clé de jour', a === b);
  assert('cible dans [20, 60]', a >= 20 && a <= 60 && c >= 20 && c <= 60, `a=${a} c=${c}`);
  assert('config du défi = Sprint 15 s', L.DAILY_CONFIG.tempo === 'sprint' && L.DAILY_CONFIG.duration === 15000);

  const dayKeyOf = (iso) => String(iso).slice(0, 10);
  const today = '2026-10-29';
  const target = 30;
  const base = { mode: 'challenge', tempo: 'sprint', duration: 15000, metric: 'count', date: '2026-10-29T08:00:00Z' };
  const done = (h) => L.isDailyDone(h, { todayKey: today, target, dayKeyOf });
  assert('Sprint 15 s ≥ cible aujourd’hui → réussi', done([{ ...base, score: 31 }]));
  assert('Sprint 15 s terminé explicitement → réussi', done([{ ...base, score: 31, completed: true, elapsedDuration: 15000 }]));
  assert('tentative écourtée malgré la cible atteinte → non réussi', !done([{ ...base, score: 31, completed: false, elapsedDuration: 9000 }]));
  assert('score sous la cible → non réussi', !done([{ ...base, score: 29 }]));
  assert('autre jour → non réussi', !done([{ ...base, score: 40, date: '2026-10-28T08:00:00Z' }]));
  assert('mode Fun (points) → ne valide pas', !done([{ ...base, mode: 'fun', score: 500 }]));
  assert('Endurance 60 s → ne valide pas', !done([{ ...base, tempo: 'endurance', duration: 60000, score: 80 }]));
  assert('Sprint 30 s → ne valide pas', !done([{ ...base, duration: 30000, score: 50 }]));
  assert('Rythmé 15 s → ne valide pas', !done([{ ...base, mode: 'rythme', tempo: undefined, score: 45 }]));
}

/* ---------- MOD-08 : bonus de centaine ---------- */
{
  assert('aucune centaine franchie → 0', L.centuryBonus(10, 95).bonus === 0);
  assert('une centaine franchie → +10', L.centuryBonus(95, 105).bonus === 10);
  const two = L.centuryBonus(180, 320);
  assert('deux centaines franchies d’un coup → +20', two.bonus === 20 && two.centuries === 2, JSON.stringify(two));
  assert('valeurs invalides → 0', L.centuryBonus(NaN, 300).bonus === 0);
  assert('pas de bonus en descente', L.centuryBonus(250, 150).bonus === 0);
}

/* ---------- MOD-18 : horloge monotone ---------- */
{
  // Run démarré à perf=1000 ; maintenant perf=4000, epoch=50_000 → départ epoch = 47_000
  assert('epochFromPerf convertit un départ monotone en epoch', L.epochFromPerf(1000, 4000, 50000) === 47000);
  // Un saut d'horloge système (epoch +1 h) ne change pas le temps écoulé vu par Date.now()-start
  const start = L.epochFromPerf(1000, 4000, 50000 + 3600000);
  assert('temps écoulé indépendant d’un saut d’horloge système', (50000 + 3600000) - start === 3000);
}

/* ---------- MOD-18 : recommandation sans unités hétérogènes ---------- */
{
  const keyOf = (s) => s.metricKey;
  // Fun en points (scores énormes) ne doit PAS écraser Challenge en nombre de tours.
  const h = [
    { mode: 'challenge', metricKey: 'c', score: 40 },
    { mode: 'challenge', metricKey: 'c', score: 40 },
    { mode: 'challenge', metricKey: 'c', score: 40 },
    { mode: 'fun', metricKey: 'f', score: 3000 },
    { mode: 'fun', metricKey: 'f', score: 300 }
  ];
  // challenge : forme 1.0 (au record à chaque fois) ; fun : (1 + 0.1)/2 = 0.55
  // le plus utilisé (challenge) est aussi le plus fort → pousse vers le plus faible (fun)
  assert('mode préféré déjà au top → pousse vers le plus faible', L.recommendModeId(h, keyOf) === 'fun',
    `→ ${L.recommendModeId(h, keyOf)}`);
  const h2 = [
    { mode: 'challenge', metricKey: 'c', score: 10 },
    { mode: 'challenge', metricKey: 'c', score: 40 },
    { mode: 'challenge', metricKey: 'c', score: 10 },
    { mode: 'fun', metricKey: 'f', score: 100 }
  ];
  assert('mode préféré pas le plus fort → recommande le préféré', L.recommendModeId(h2, keyOf) === 'challenge',
    `→ ${L.recommendModeId(h2, keyOf)}`);
  assert('historique vide → challenge', L.recommendModeId([], keyOf) === 'challenge');
}

/* ---------- DAT-18 : retour de partage ---------- */
{
  const f = L.shareFeedback;
  assert('ancienne forme webshare → partagé', f({ ok: true, method: 'webshare' }, 'card').shared === true);
  assert('nouvelle forme share → partagé', f({ ok: true, method: 'share' }, 'card').shared === true);
  const dl = f({ ok: true, method: 'download' }, 'card');
  assert('téléchargement → PAS marqué partagé', dl.shared === false && /télécharg/i.test(dl.message), dl.message);
  const cancel = f({ ok: false, reason: 'cancelled' }, 'video');
  assert('annulation → message d’annulation', cancel.shared === false && /annul/i.test(cancel.message), cancel.message);
  const none = f({ ok: false, reason: 'no-video' }, 'video');
  assert('absence de replay → message distinct', /aucun replay/i.test(none.message) && none.message !== cancel.message, none.message);
  const clip = f({ ok: true, method: 'clipboard' }, 'vs');
  assert('défi copié → message presse-papier, pas partagé', clip.shared === false && /copi/i.test(clip.message), clip.message);
  assert('réponse absente → pas partagé', f(undefined, 'card').shared === false);
}

/* ---------- MOD-11 : indicateur « corps partiel » ---------- */
{
  const tr = L.createPartialBodyTracker(500);
  assert('visibilité OK → pas d’indicateur', tr.update(0, true) === false);
  assert('perte brève (< 500 ms) → pas d’indicateur', tr.update(100, false) === false && tr.update(400, false) === false);
  assert('perte prolongée (≥ 500 ms) → indicateur', tr.update(600, false) === true);
  assert('retour de visibilité → indicateur retiré', tr.update(650, true) === false);
  assert('nouvelle perte → délai réarmé', tr.update(700, false) === false && tr.update(1250, false) === true);
  tr.reset();
  assert('reset → indicateur retiré et délai réarmé', tr.update(1300, false) === false);

  // Rendu DOM : libellé caméra mémorisé puis restauré
  const el = {
    textContent: 'Frontale', attrs: { 'aria-label': 'Caméra frontale' }, dataset: {},
    getAttribute(n) { return this.attrs[n] ?? null; }, setAttribute(n, v) { this.attrs[n] = v; },
    removeAttribute(n) { delete this.attrs[n]; }
  };
  globalThis.document = { querySelector: (s) => (s === '#run-camera-state' ? el : null) };
  L.renderPartialBody(true);
  assert('rendu : libellé « corps partiel » + état', /partiel/i.test(el.textContent) && el.dataset.state === 'partial');
  L.renderPartialBody(true);
  L.renderPartialBody(false);
  assert('rendu : libellé caméra restauré (appel répété idempotent)', el.textContent === 'Frontale'
    && el.attrs['aria-label'] === 'Caméra frontale' && !el.dataset.state, el.textContent);
  delete globalThis.document;
}

/* ---------- I4 / DAT-01 / MOD-06 / DAT-09 : ordre de finalisation ---------- */
{
  const log = [];
  const steps = (over = {}) => ({
    stopRecording: async () => { log.push('stopRec'); return 'blob'; },
    buildResult: (blob) => { log.push(`build:${blob}`); return { id: '1' }; },
    persist: async () => { log.push('save'); },
    persistVideo: async () => { log.push('video'); },
    render: () => log.push('render'),
    show: () => log.push('show'),
    onInterrupted: () => log.push('interrupted'),
    onError: (e, r) => log.push(`error:${e.message}:${r ? r.id : 'none'}`),
    release: () => log.push('release'),
    ...over
  });

  const r1 = await L.finalizeSession(steps());
  assert('ordre : stopRec → build → save → vidéo → rendu → navigation → release',
    log.join(',') === 'stopRec,build:blob,save,video,render,show,release', log.join(','));
  assert('résultat renvoyé', r1?.id === '1');

  log.length = 0;
  await L.finalizeSession(steps({ persist: async () => { log.push('save'); throw new Error('quota'); } }));
  assert('échec de sauvegarde → onError avec le résultat, pas de rendu, release',
    log.join(',') === 'stopRec,build:blob,save,error:quota:1,release', log.join(','));

  log.length = 0;
  await L.finalizeSession(steps({ interrupted: true }));
  assert('interruption → stopRec, onInterrupted, release (aucune sauvegarde)',
    log.join(',') === 'stopRec,interrupted,release', log.join(','));

  log.length = 0;
  await L.finalizeSession(steps({ stopRecording: async () => { log.push('stopRec'); throw new Error('rec'); } }));
  assert('échec stopRec → onError sans résultat, release',
    log.join(',') === 'stopRec,error:rec:none,release', log.join(','));

  log.length = 0;
  let threw = false;
  try {
    await L.finalizeSession(steps({ onError: () => { log.push('error'); throw new Error('handler'); } , persist: async () => { throw new Error('x'); } }));
  } catch { threw = true; }
  assert('release appelé même si onError lève', log.includes('release'), log.join(','));
  assert('une exception du gestionnaire d’erreur ne remonte pas', !threw);
}

console.log(`\nRÉSULTAT : ${passed} OK, ${failed} FAIL`);
if (failed) process.exit(1);
