/* ============================================================
   ORI-CHALLENGE — Test détection des types de mouvement Fun
   Exécution : node tests/test-fun-move-types.js
   Module PUR modules/move-types.js (aucun DOM requis).
   Prouve : détection tête / bassin / bras / mains / genoux / jambes,
   vitesses normalisées par le torse, indépendance au FPS (dt réel),
   MOVE_TYPES étendu, speeds par joint pour l'ancrage des effets.
   ============================================================ */

let passed = 0, failed = 0;
function assert(name, cond, detail = '') {
  if (cond) { passed++; console.log(`  ✓ ${name}`); }
  else { failed++; console.log(`  ✗ ${name} ${detail}`); }
}

const { detectMoveTypes, MOVE_TYPES } = await import('../modules/move-types.js');

/* ---------- Fixture : pose neutre, articulations déplaçables ---------- */
const mk = (x, y, v = 0.9) => ({ x, y, z: 0, visibility: v });

function basePose() {
  const lm = [];
  for (let i = 0; i < 33; i++) lm.push(mk(0.5, 0.5));
  lm[0]  = mk(0.5, 0.25);                       // nez
  lm[11] = mk(0.42, 0.35); lm[12] = mk(0.58, 0.35); // épaules
  lm[13] = mk(0.40, 0.40); lm[14] = mk(0.60, 0.40); // coudes
  lm[15] = mk(0.38, 0.45); lm[16] = mk(0.62, 0.45); // poignets
  lm[19] = mk(0.38, 0.48); lm[20] = mk(0.62, 0.48); // petits doigts
  lm[23] = mk(0.46, 0.60); lm[24] = mk(0.54, 0.60); // hanches
  lm[25] = mk(0.47, 0.72); lm[26] = mk(0.53, 0.72); // genoux
  lm[27] = mk(0.47, 0.90); lm[28] = mk(0.53, 0.90); // chevilles
  return lm;
}

const TORSO = 0.22; // distance épaules → hanches de la pose

function freshState() {
  return { prevLm: null, prevT: null };
}

console.log('Test détection Fun — types étendus (tête/bassin/bras/mains/genoux/jambes)');

/* --- 1. MOVE_TYPES étendu --- */
{
  assert('MOVE_TYPES a genoux', !!MOVE_TYPES.genoux, JSON.stringify(Object.keys(MOVE_TYPES)));
  assert('MOVE_TYPES a jambes', !!MOVE_TYPES.jambes);
  assert('MOVE_TYPES a mains', !!MOVE_TYPES.mains);
  assert('MOVE_TYPES a combine', !!MOVE_TYPES.combine);
}

/* --- 2. Aucun mouvement → aucun type --- */
{
  const s = freshState();
  detectMoveTypes(basePose(), TORSO, 1000, s); // amorce
  const r = detectMoveTypes(basePose(), TORSO, 1080, s); // pose identique
  assert('pose immobile → aucun type', r.types.size === 0, `types=${[...r.types]}`);
  assert('speeds peuplé (11 joints suivis)', r.speeds.size === 11, `size=${r.speeds.size}`);
}

/* --- 3. Mains rapides → bras + mains --- */
{
  const s = freshState();
  detectMoveTypes(basePose(), TORSO, 1000, s);
  const lm = basePose();
  lm[15] = mk(0.68, 0.45); lm[16] = mk(0.32, 0.45); // poignets déplacés de 0.30
  const r = detectMoveTypes(lm, TORSO, 1080, s);    // dt 80 ms → ~17 u/s par main
  assert('mains rapides → bras', r.types.has('bras'), `types=${[...r.types]}`);
  assert('mains rapides → mains', r.types.has('mains'), `types=${[...r.types]}`);
}

/* --- 4. Hanches → bassin ; nez → tête --- */
{
  const s = freshState();
  detectMoveTypes(basePose(), TORSO, 1000, s);
  const lm = basePose();
  lm[23] = mk(0.30, 0.60); lm[24] = mk(0.70, 0.60); // hanches écartées (roulis)
  const r = detectMoveTypes(lm, TORSO, 1080, s);
  assert('hanches → bassin', r.types.has('bassin'), `types=${[...r.types]}`);

  const s2 = freshState();
  detectMoveTypes(basePose(), TORSO, 1000, s2);
  const lm2 = basePose();
  lm2[0] = mk(0.25, 0.25); // nez déplacé
  const r2 = detectMoveTypes(lm2, TORSO, 1080, s2);
  assert('nez → tete', r2.types.has('tete'), `types=${[...r2.types]}`);
}

/* --- 5. Genoux → genoux ; chevilles → jambes --- */
{
  const s = freshState();
  detectMoveTypes(basePose(), TORSO, 1000, s);
  const lm = basePose();
  lm[25] = mk(0.65, 0.72); lm[26] = mk(0.35, 0.72); // genoux déplacés
  const r = detectMoveTypes(lm, TORSO, 1080, s);
  assert('genoux → genoux', r.types.has('genoux'), `types=${[...r.types]}`);

  const s2 = freshState();
  detectMoveTypes(basePose(), TORSO, 1000, s2);
  const lm2 = basePose();
  lm2[27] = mk(0.70, 0.90); lm2[28] = mk(0.30, 0.90); // chevilles déplacées
  const r2 = detectMoveTypes(lm2, TORSO, 1080, s2);
  assert('chevilles → jambes', r2.types.has('jambes'), `types=${[...r2.types]}`);
}

/* --- 6. Indépendance au FPS : même vitesse → mêmes types à 15/30/60 fps --- */
{
  const run = (fps) => {
    const dt = 1000 / fps;
    const s = freshState();
    detectMoveTypes(basePose(), TORSO, 1000, s);
    // vitesse constante : déplacement proportionnel au dt
    const lm = basePose();
    const d = 3.5 * TORSO * (dt / 1000); // ~3,5 u/s par main
    lm[15] = mk(0.38 + d, 0.45);
    lm[16] = mk(0.62 - d, 0.45);
    return detectMoveTypes(lm, TORSO, 1000 + dt, s).types;
  };
  const t15 = run(15), t30 = run(30), t60 = run(60);
  const canon = [...t15].sort().join(',');
  assert('types identiques à 15/30/60 fps (même vitesse)',
    [...t30].sort().join(',') === canon && [...t60].sort().join(',') === canon,
    `15=[${[...t15]}] 30=[${[...t30]}] 60=[${[...t60]}]`);
  assert('vitesse 3,5 u/s → bras et mains actifs', t15.has('bras') && t15.has('mains'), `types=${[...t15]}`);
}

/* --- 7. Vitesse faible → aucun type (bruit) --- */
{
  const s = freshState();
  detectMoveTypes(basePose(), TORSO, 1000, s);
  const lm = basePose();
  lm[15] = mk(0.385, 0.45); // déplacement minuscule (0.005 sur 80 ms ≈ 0,28 u/s)
  const r = detectMoveTypes(lm, TORSO, 1080, s);
  assert('micro-mouvement → aucun type (bruit filtré)', r.types.size === 0, `types=${[...r.types]}`);
}

console.log(`\nRÉSULTAT : ${passed} OK, ${failed} FAIL`);
if (failed) process.exit(1);
