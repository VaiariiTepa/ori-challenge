import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { createDOM } from './helpers/mini-dom.js';

const { document, add } = createDOM(); globalThis.document = document;
const memory = new Map();
globalThis.localStorage = { getItem: (key) => memory.get(key) ?? null, setItem: (key, value) => memory.set(key, value), removeItem: (key) => memory.delete(key) };
const pulses = [];
Object.defineProperty(globalThis, 'navigator', { value: { vibrate: (pattern) => { pulses.push(pattern); return true; } }, configurable: true });
for (const id of ['result-score', 'run-combo-banner', 'run-combo-badge', 'run-stage']) add(id);
const { saveSettings } = await import('../modules/storage.js');
const { animateScore, updateLiveCombo, resetLiveCombo, triggerHaptic } = await import('../modules/result-effects.js');
let passed = 0;
const check = (label, fn) => { fn(); passed++; console.log(`  ✓ ${label}`); };
check('haptics false bloque résultat, combo et motifs de pack', () => {
  saveSettings({ haptics: false });
  animateScore(42); resetLiveCombo(); updateLiveCombo({ count: 12, cadence: 2.2 }); triggerHaptic([12, 35, 18]);
  assert.deepEqual(pulses, []);
});
check('réactivation prise en compte sans rechargement', () => {
  saveSettings({ haptics: true }); triggerHaptic(8);
  assert.deepEqual(pulses, [8]);
  saveSettings({ haptics: false }); triggerHaptic(8);
  assert.deepEqual(pulses, [8]);
});
check('tous les accès matériels passent par le garde central', () => {
  const direct = readdirSync(new URL('../modules/', import.meta.url)).filter((file) => file.endsWith('.js'))
    .filter((file) => /navigator\.vibrate\(/.test(readFileSync(new URL(`../modules/${file}`, import.meta.url), 'utf8')));
  assert.deepEqual(direct, ['haptics.js']);
});
const html = readFileSync(new URL('../index.template.html', import.meta.url), 'utf8');
const css = readFileSync(new URL('../styles/design-system.css', import.meta.url), 'utf8');
check('gabarit : tous les écrans inactifs sont exclus avant JavaScript', () => {
  const screens = [...html.matchAll(/<section\b[^>]*id="screen-[^>]+>/g)].map((match) => match[0]);
  assert.ok(screens.length > 10);
  for (const screen of screens) if (!screen.includes('class="screen active"')) {
    assert.match(screen, /\bhidden\b/); assert.match(screen, /\binert\b/); assert.match(screen, /aria-hidden="true"/);
  }
  assert.match(css, /\.screen\[hidden\]\s*\{\s*display:\s*none\s*!important/);
});
check('aucun masque paysage sur les écrans de lecture', () => {
  assert.ok(!css.includes('body::after'));
  assert.match(css, /body\[data-screen="calibration"\]/);
  assert.match(css, /pointer-events:\s*none/);
});
check('graphique : sélection, résumé et tableau avec en-têtes', () => {
  assert.match(html, /<label[^>]+for="stats-metric"/);
  assert.match(html, /id="stats-canvas"[^>]+aria-describedby="stats-chart-summary"/);
  assert.match(html, /<table id="stats-data-table">[\s\S]*?<caption>[\s\S]*?<th scope="col">Date/);
  assert.match(html, /id="stats-data-details"/);
});
console.log(`\nRÉSULTAT : ${passed} OK, 0 FAIL`);
