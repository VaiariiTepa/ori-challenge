/* MediaPipe peut livrer une pose partielle pendant une reprise caméra.
 * Le signal doit alors être ignoré proprement, jamais produire NaN/exception. */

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

const { buildSignal } = await import('../modules/modes.js');
const full = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, visibility: 0.9 }));

assert('pose partielle sans bassin → signal nul', buildSignal(full.map((p, i) => i === 23 ? null : p), null) === null);
assert('coordonnée non finie → signal nul', buildSignal(full.map((p, i) => i === 11 ? { ...p, x: NaN } : p), null) === null);
const signal = buildSignal(full, [{ x: 0, z: 0 }, ...Array.from({ length: 22 }, () => ({ x: 0, z: 0 })), { x: -0.1, z: 0 }, { x: 0.1, z: 0 }]);
assert('pose complète → signal fini', signal && Object.values(signal).every((value) => typeof value !== 'number' || Number.isFinite(value)));

/* P0-1 : le cadrage se juge dans la zone VISIBLE, pas dans la source entière.
   Cas réel : source 720x1280 dans une boîte 9:20 → 20 % de la largeur rognés,
   la zone visible vaut x ∈ [0.10, 0.90] alors que inFrame acceptait ]0.03, 0.97[. */
const VIEW_9_20 = { x0: 0.10, y0: 0.00, x1: 0.90, y1: 1.00 };

function poseWithShouldersAt(x) {
  const p = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, visibility: 0.9 }));
  // Écart volontairement serré : à x = 0.06, l'épaule gauche tombe à 0.04,
  // donc dans la source entière (> 0.02) mais hors de l'écran (< 0.10 + marge).
  p[11] = { x: x - 0.02, y: 0.30, visibility: 0.9 };  // épaule gauche
  p[12] = { x: x + 0.02, y: 0.30, visibility: 0.9 };  // épaule droite
  p[23] = { x: x - 0.015, y: 0.55, visibility: 0.9 };
  p[24] = { x: x + 0.015, y: 0.55, visibility: 0.9 };
  p[25] = { x: x - 0.015, y: 0.75, visibility: 0.9 };
  p[26] = { x: x + 0.015, y: 0.75, visibility: 0.9 };
  p[0]  = { x: x,         y: 0.10, visibility: 0.9 };  // nez
  p[27] = { x: x - 0.015, y: 0.95, visibility: 0.9 };  // cheville gauche
  p[28] = { x: x + 0.015, y: 0.95, visibility: 0.9 };
  return p;
}

// Sujet centré : passe dans les deux repères.
assert('sujet centré → dans le cadre (zone visible)',
  buildSignal(poseWithShouldersAt(0.5), null, VIEW_9_20).inFrame === true);

// x = 0.06 : l'épaule gauche (0.04) est dans la source entière (> 0.02)
// mais hors de l'écran, puisque la zone visible commence à 0.10 + marge.
const cropped = buildSignal(poseWithShouldersAt(0.06), null, VIEW_9_20);
const onFullSource = buildSignal(poseWithShouldersAt(0.06), null, null);
assert('épaule à 0.04 → acceptée sur la source entière (ancien comportement)',
  onFullSource.inFrame === true);
assert('épaule à 0.04 → REFUSÉE dans la zone visible (nouveau comportement)',
  cropped.inFrame === false);

// Symétrie : même chose à droite de l'écran.
assert('épaule à 0.96 → refusée dans la zone visible',
  buildSignal(poseWithShouldersAt(0.94), null, VIEW_9_20).inFrame === false);

// view null → comportement historique inchangé (non régression).
assert('view null → repère source entier',
  buildSignal(poseWithShouldersAt(0.06), null, null).inFrame === true);

/* P1-4 : la taille du corps est mesurée. */
const sized = buildSignal(poseWithShouldersAt(0.5), null, VIEW_9_20);
assert('bodyFrac cohérent (0.10 → 0.95)', Math.abs(sized.bodyFrac - 0.85) < 0.001, JSON.stringify(sized.bodyFrac));
assert('bodyFrac borné à [0,1]', sized.bodyFrac >= 0 && sized.bodyFrac <= 1);
assert('bodyPx fini même sans dimensions vidéo', Number.isFinite(sized.bodyPx));

/* fullBodyFramed exige que les points soient DANS la zone visible, pas
   seulement au-delà d'un seuil : une tête qui dépasse en haut de l'écran, ou
   des pieds coupés en bas, ne doivent pas être comptés comme bien cadrés. */
const VIEW_CROP_TB = { x0: 0.10, y0: 0.20, x1: 0.90, y1: 0.90 };
// Sujet contenu dans [0.20, 0.90] : nez à 0.25, chevilles à 0.85.
const inside = poseWithShouldersAt(0.5);
inside[0] = { x: 0.5, y: 0.25, visibility: 0.9 };
inside[27] = { x: 0.485, y: 0.85, visibility: 0.9 };
inside[28] = { x: 0.515, y: 0.85, visibility: 0.9 };
const centered = buildSignal(inside, null, VIEW_CROP_TB);
assert('sujet entièrement dans la zone rognée haut/bas → bien cadré',
  centered.fullBodyFramed === true, JSON.stringify(centered));

const headAbove = poseWithShouldersAt(0.5);
headAbove[0] = { x: 0.5, y: 0.05, visibility: 0.9 };   // au-dessus de y0 = 0.20
assert('tête dépassant au-dessus de l’écran → corps entier non cadré',
  buildSignal(headAbove, null, VIEW_CROP_TB).fullBodyFramed === false);

const feetBelow = poseWithShouldersAt(0.5);
feetBelow[27] = { x: 0.485, y: 0.99, visibility: 0.9 };  // sous y1 = 0.90
feetBelow[28] = { x: 0.515, y: 0.99, visibility: 0.9 };
assert('pieds coupés sous l’écran → corps entier non cadré',
  buildSignal(feetBelow, null, VIEW_CROP_TB).fullBodyFramed === false);

console.log(`\nRÉSULTAT : ${passed} OK, ${failed} FAIL`);
if (failed) process.exit(1);
