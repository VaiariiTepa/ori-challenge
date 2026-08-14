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

console.log(`\nRÉSULTAT : ${passed} OK, ${failed} FAIL`);
if (failed) process.exit(1);
