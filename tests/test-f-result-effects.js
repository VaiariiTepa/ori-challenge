/* ============================================================
   ORI-CHALLENGE — Test lot F : effets de résultat (audit multi-angles)
   Exécution : node tests/test-f-result-effects.js
   Prouve :
   - AUD-10 / UI-05 : la courbe se dessine quand le conteneur a une taille
     réelle (ResizeObserver), se redessine au resize, aucune largeur inline ;
   - AUD-11 / DIF-04 : aucune valeur inventée (bloc masqué si cadence ou
     régularité absente), méta = vraies valeurs, libellé « indicatif » ;
   - AUD-19 : hystérésis des paliers de combo, pas d'annonce avant 10 hits,
     pas de pop/vibration rejoués sur oscillation ;
   - AUD-18 : code mort retiré (import arcadeRank, scoreAnimRaf).
   ============================================================ */

import { readFileSync } from 'node:fs';

let passed = 0, failed = 0;
function assert(name, cond, detail = '') {
  if (cond) { passed++; console.log(`  ✓ ${name}`); }
  else { failed++; console.log(`  ✗ ${name} ${detail}`); }
}

/* ---------- Stubs DOM ---------- */
function classList(initial = []) {
  const set = new Set(initial);
  return {
    add: (...c) => c.forEach((x) => set.add(x)),
    remove: (...c) => c.forEach((x) => set.delete(x)),
    toggle: (c, on) => { const v = on === undefined ? !set.has(c) : !!on; if (v) set.add(c); else set.delete(c); return v; },
    contains: (c) => set.has(c),
    _set: set
  };
}
function el(extra = {}) {
  const e = {
    textContent: '', style: {}, attrs: {}, offsetWidth: 0, classList: classList(extra.classes || []),
    setAttribute(k, v) { this.attrs[k] = String(v); },
    getAttribute(k) { return this.attrs[k] ?? null; },
    removeAttribute(k) { delete this.attrs[k]; },
    appendChild() {}, remove() {},
    ...extra
  };
  Object.defineProperty(e, 'className', {
    get() { return [...e.classList._set].join(' '); },
    set(v) { e.classList._set.clear(); String(v).split(/\s+/).filter(Boolean).forEach((c) => e.classList._set.add(c)); }
  });
  return e;
}

const drawLog = { stroke: 0 };
const ctx2d = new Proxy({}, {
  get: (t, k) => {
    if (k in t) return t[k];
    if (k === 'createLinearGradient') return () => ({ addColorStop() {} });
    if (k === 'stroke') return () => { drawLog.stroke++; };
    return () => {};
  },
  set: (t, k, v) => { t[k] = v; return true; }
});

const wrap = el({ clientWidth: 0 });
const canvas = el({ width: 480, height: 90, clientWidth: 0, clientHeight: 90, parentElement: wrap, getContext: () => ctx2d });
const meta = el();
const banner = el({ classes: ['hidden'] });
const badge = el();
const stage = el();
const nodes = {
  '#result-wave-wrap': wrap,
  '#result-wave-canvas': canvas,
  '#result-wave-meta': meta,
  '#run-combo-banner': banner,
  '#run-combo-badge': badge,
  '#run-stage': stage,
  '#result-score': el()
};
globalThis.document = {
  querySelector: (s) => nodes[s] || null,
  createElement: () => el()
};

const observers = [];
class FakeRO {
  constructor(cb) { this.cb = cb; this.targets = new Set(); observers.push(this); }
  observe(t) { this.targets.add(t); }
  unobserve(t) { this.targets.delete(t); }
  disconnect() { this.targets.clear(); }
}
globalThis.window = { devicePixelRatio: 1, ResizeObserver: FakeRO, addEventListener() {} };
globalThis.ResizeObserver = FakeRO;
globalThis.requestAnimationFrame = () => 1;

let vibrations = 0;
Object.defineProperty(globalThis, 'navigator', {
  value: { vibrate: () => { vibrations++; return true; } }, configurable: true, writable: true
});

const fx = await import('../modules/result-effects.js');

function fireResize(width) {
  canvas.clientWidth = width;
  wrap.clientWidth = width + 32;
  for (const ro of observers) {
    if (ro.targets.size) ro.cb([...ro.targets].map((target) => ({ target, contentRect: { width } })));
  }
}

console.log('Test lot F — effets de résultat');

/* --- AUD-11 : pas de valeurs inventées --- */
{
  fx.renderArcadeRank({ mode: 'fun', score: 120 });
  assert('Fun sans cadence → bloc onde masqué', wrap.classList.contains('hidden'));
  assert('Fun → méta non inventée', !/2\.5|85/.test(meta.textContent), meta.textContent);

  fx.renderArcadeRank({ mode: 'challenge', cadence: 2.4 });
  assert('régularité absente → bloc masqué (pas de 0.85 inventé)', wrap.classList.contains('hidden'));
}

/* --- AUD-10 : dessin à la taille réelle --- */
{
  canvas.width = 480;
  fx.renderArcadeRank({ mode: 'challenge', cadence: 2.4, reg: 0.8 });
  assert('données réelles → bloc visible', !wrap.classList.contains('hidden'));
  assert('méta = vraies valeurs (2.4 t/s, 80 %)', /2[.,]4/.test(meta.textContent) && /80/.test(meta.textContent), meta.textContent);
  assert('libellé honnête « indicatif »', /indicatif/i.test(meta.textContent + (canvas.attrs['aria-label'] || '')),
    `${meta.textContent} | ${canvas.attrs['aria-label']}`);
  assert('conteneur sans taille → pas de dessin déformé (largeur intacte)', canvas.width === 480, `w=${canvas.width}`);
  assert('ResizeObserver posé', observers.some((o) => o.targets.size > 0));

  fireResize(312);
  assert('taille réelle reçue → canvas dimensionné à la largeur de contenu', canvas.width === 312, `w=${canvas.width}`);
  assert('aucune largeur inline (pas de style.width)', !canvas.style.width, `style.width=${canvas.style.width}`);

  const strokes = drawLog.stroke;
  fireResize(200);
  assert('redessin au resize', canvas.width === 200 && drawLog.stroke > strokes, `w=${canvas.width}`);
}

/* --- AUD-19 : combo avec hystérésis --- */
{
  fx.resetLiveCombo();
  vibrations = 0;
  fx.updateLiveCombo({ count: 1, cadence: 2.5 });
  assert('avant 10 hits : aucune annonce même à cadence élevée', banner.classList.contains('hidden'));
  assert('avant 10 hits : aucune vibration', vibrations === 0, `v=${vibrations}`);

  fx.updateLiveCombo({ count: 10, cadence: 1 });
  assert('10 hits → palier 1 annoncé', !banner.classList.contains('hidden') && badge.textContent.length > 0, badge.textContent);
  assert('palier 1 → 1 vibration', vibrations === 1, `v=${vibrations}`);
  const tier1Text = badge.textContent;

  fx.updateLiveCombo({ count: 11, cadence: 2.9 });
  assert('cadence 2.9 → palier 2', badge.textContent !== tier1Text, badge.textContent);
  assert('palier 2 → 2e vibration', vibrations === 2, `v=${vibrations}`);
  const tier2Text = badge.textContent;

  fx.updateLiveCombo({ count: 12, cadence: 2.6 });
  assert('hystérésis : légère baisse (2.6) → palier 2 conservé', badge.textContent === tier2Text, badge.textContent);

  fx.updateLiveCombo({ count: 13, cadence: 2.0 });
  assert('vraie baisse → palier 1', badge.textContent === tier1Text, badge.textContent);
  assert('rétrogradation sans vibration', vibrations === 2, `v=${vibrations}`);

  badge.className = 'run-combo-badge';
  fx.updateLiveCombo({ count: 14, cadence: 2.9 });
  assert('re-promotion au palier 2 affichée', badge.textContent === tier2Text, badge.textContent);
  assert('re-promotion : pas de vibration rejouée', vibrations === 2, `v=${vibrations}`);
  assert('re-promotion : pas d’animation pop rejouée', !badge.classList.contains('combo-pop-anim'), badge.className);

  fx.resetLiveCombo();
  fx.updateLiveCombo({ count: 10, cadence: 1 });
  assert('nouveau run : palier 1 de nouveau célébré', vibrations === 3, `v=${vibrations}`);
}

/* --- AUD-18 : code mort retiré --- */
{
  const src = readFileSync(new URL('../modules/result-effects.js', import.meta.url), 'utf8');
  assert('import arcadeRank inutilisé retiré', !/arcadeRank/.test(src));
  assert('scoreAnimRaf mort retiré', !/scoreAnimRaf/.test(src));
  assert('plus de valeurs inventées (|| 2.5 / ?? 0.85)', !/\|\|\s*2\.5|\?\?\s*0\.85/.test(src));
}

console.log(`\nRÉSULTAT : ${passed} OK, ${failed} FAIL`);
if (failed) process.exit(1);
