/* ============================================================
   ORI-CHALLENGE — Test lot F : Mode Magique (audit multi-angles)
   Exécution : node tests/test-f-magic.js
   Prouve :
   - AUD-01 (I6) : miroir des coordonnées géré par magic.js (x → largeur − x)
     quand #run-stage a la classe `mirrored`, texte jamais inversé ;
   - AUD-06 : clear() efface réellement le canvas (clearRect) ;
   - AUD-07 : pas de shadowBlur par particule (halo par sprite pré-rendu),
     physique intégrée en dt (indépendante du FPS) ;
   - AUD-08 : cooldown du halo couronne, budget ambiant + réserve signature ;
   - AUD-09 : mouvement réduit (réglage OU prefers-reduced-motion) ;
   - AUD-14 : clear()/resetSmooth() réinitialisent tout le suivi inter-frame ;
   - AUD-15 : écouteurs contextlost/contextrestored posés une seule fois ;
   - AUD-18 : plus de couleurs néon héritées dans les callouts.
   ============================================================ */

import { readFileSync } from 'node:fs';

let passed = 0, failed = 0;
function assert(name, cond, detail = '') {
  if (cond) { passed++; console.log(`  ✓ ${name}`); }
  else { failed++; console.log(`  ✗ ${name} ${detail}`); }
}

/* ---------- Stubs DOM/RAF ---------- */

globalThis.requestAnimationFrame = () => 1;
globalThis.cancelAnimationFrame = () => {};

/** Contexte 2D espion : enregistre les appels utiles. */
function makeCtx() {
  const log = { clearRect: 0, scale: [], shadowBlurSets: [], drawImage: 0, arc: 0 };
  const ctx = {
    log,
    set shadowBlur(v) { log.shadowBlurSets.push(v); },
    get shadowBlur() { return 0; },
    clearRect() { log.clearRect++; },
    scale(x, y) { log.scale.push([x, y]); },
    drawImage() { log.drawImage++; },
    arc() { log.arc++; },
    save() {}, restore() {}, translate() {}, rotate() {}, beginPath() {}, fill() {},
    fillText() {}, strokeText() {}, fillRect() {},
    createRadialGradient() { return { addColorStop() {} }; }
  };
  return ctx;
}

globalThis.document = {
  hidden: false,
  documentElement: { dataset: {} },
  createElement: (tag) => {
    if (tag === 'video') {
      return { playsInline: false, muted: false, autoplay: false, style: {}, videoWidth: 0, videoHeight: 0, readyState: 0 };
    }
    if (tag === 'canvas') {
      const c = makeCtx();
      return { width: 0, height: 0, style: {}, getContext: () => c };
    }
    return { style: {}, className: '', textContent: '' };
  },
  querySelectorAll: () => [],
  querySelector: () => null
};
globalThis.window = { devicePixelRatio: 1 };

const { magic } = await import('../modules/magic.js');

function makeCanvas({ mirrored = false } = {}) {
  const ctx = makeCtx();
  const listeners = { add: 0, remove: 0 };
  const host = {
    getBoundingClientRect: () => ({ width: 300, height: 500 }),
    classList: { contains: (c) => c === 'mirrored' && host._mirrored },
    _mirrored: mirrored
  };
  return {
    ctx, listeners, host,
    width: 300, height: 500,
    parentElement: host,
    getContext: () => ctx,
    addEventListener: () => { listeners.add++; },
    removeEventListener: () => { listeners.remove++; }
  };
}

function fresh(canvas) {
  magic.setEnabled(false);
  magic.attach(canvas);
  magic.setSurface({ sourceWidth: 300, sourceHeight: 500, width: 300, height: 500, fit: 'contain' });
  magic.setEnabled(true);
  magic.particles = [];
  magic.callouts = [];
  magic._lastCalloutT = {};
}

console.log('Test lot F — Mode Magique');

/* --- AUD-01 : miroir des coordonnées --- */
{
  const c = makeCanvas({ mirrored: false });
  fresh(c);
  magic.callout({ x: 0.2, y: 0.5 }, 'A', '#fff', 'a');
  assert('non miroité : x = 0.2 × largeur', Math.abs(magic.callouts[0].x - 60) < 1e-6, `x=${magic.callouts[0]?.x}`);

  c.host._mirrored = true;
  magic._lastCalloutT = {};
  magic.callouts = [];
  magic.callout({ x: 0.2, y: 0.5 }, 'B', '#fff', 'b');
  assert('miroité : x = largeur − 0.2 × largeur (I6)', Math.abs(magic.callouts[0].x - 240) < 1e-6, `x=${magic.callouts[0]?.x}`);

  // Miroir appliqué UNE seule fois même si setSurface reçoit mirrored:true
  magic.setSurface({ sourceWidth: 300, sourceHeight: 500, width: 300, height: 500, fit: 'contain', mirrored: true });
  magic._lastCalloutT = {};
  magic.callouts = [];
  magic.callout({ x: 0.2, y: 0.5 }, 'C', '#fff', 'c');
  assert('miroir non appliqué deux fois', Math.abs(magic.callouts[0].x - 240) < 1e-6, `x=${magic.callouts[0]?.x}`);

  // Texte jamais inversé : aucun scale(x<0) pendant le rendu
  magic.trigger({ x: 0.2, y: 0.5 }, 3);
  magic.loop();
  assert('rendu sans scale négatif (texte à l’endroit)', c.ctx.log.scale.every(([sx]) => sx >= 0),
    JSON.stringify(c.ctx.log.scale.slice(0, 5)));
}

/* --- AUD-06 : clear() efface le canvas --- */
{
  const c = makeCanvas();
  fresh(c);
  const before = c.ctx.log.clearRect;
  magic.clear();
  assert('clear() appelle clearRect', c.ctx.log.clearRect > before, `${before}->${c.ctx.log.clearRect}`);
}

/* --- AUD-07 : pas de shadowBlur par particule, sprite pré-rendu --- */
{
  const c = makeCanvas();
  fresh(c);
  magic.dust([{ x: 0.5, y: 0.5 }, { x: 0.4, y: 0.4 }], 'arm', 1);
  c.ctx.log.shadowBlurSets.length = 0;
  magic.loop();
  assert('poussière : aucun shadowBlur > 0 par particule',
    c.ctx.log.shadowBlurSets.every((v) => !(v > 0)), JSON.stringify(c.ctx.log.shadowBlurSets));
  assert('poussière : halo dessiné par sprite (drawImage)', c.ctx.log.drawImage > 0, `drawImage=${c.ctx.log.drawImage}`);
}

/* --- AUD-07 : physique en dt (30 fps ≈ 60 fps) --- */
{
  const realNow = performance.now.bind(performance);
  let fake = 10000;
  performance.now = () => fake;
  const runAt = (frameMs, frames) => {
    const c = makeCanvas();
    fresh(c);              // setEnabled(true) → 1re frame (base d'horloge)
    magic.trigger({ x: 0.5, y: 0.5 }, 1);
    const p = magic.particles[0];
    p.x = 0; p.y = 0; p.vx = 10; p.vy = 0; p.rotationSpeed = 0;
    for (let i = 0; i < frames; i++) { fake += frameMs; magic.loop(); }
    return p.x;
  };
  const x30 = runAt(1000 / 30, 3);
  const x60 = runAt(1000 / 60, 6);
  performance.now = realNow;
  assert('déplacement indépendant du FPS (écart < 5 %)', Math.abs(x30 - x60) / x60 < 0.05,
    `x30=${x30.toFixed(2)} x60=${x60.toFixed(2)}`);
}

/* --- AUD-08 : cooldown du halo couronne --- */
{
  const c = makeCanvas();
  fresh(c);
  magic.crownHalo({ x: 0.5, y: 0.2 }, 1);
  const n1 = magic.particles.length;
  magic.crownHalo({ x: 0.5, y: 0.2 }, 1);
  assert('crownHalo : 2e appel immédiat ignoré (cooldown)', magic.particles.length === n1,
    `${n1}->${magic.particles.length}`);
  magic.clear();
  magic.crownHalo({ x: 0.5, y: 0.2 }, 1);
  assert('crownHalo : cooldown remis à zéro par clear()', magic.particles.length > 0);
}

/* --- AUD-08 : budget ambiant + réserve signature --- */
{
  const c = makeCanvas();
  fresh(c);
  magic.dust(Array.from({ length: 500 }, () => ({ x: Math.random(), y: Math.random() })), 'arm', 1);
  const ambient = magic.particles.length;
  assert('poussière ambiante bornée sous le cap total (réserve)', ambient < 200, `ambient=${ambient}`);
  magic.clapExplosion({ x: 0.5, y: 0.5 }, 1);
  const sig = magic.particles.length - ambient;
  assert('geste signature servi malgré la poussière (16 cercles + 👏)', sig === 17, `sig=${sig}`);
  assert('cap total 200 respecté', magic.particles.length <= 200, `len=${magic.particles.length}`);
}

/* --- AUD-09 : mouvement réduit (réglage) --- */
{
  const c = makeCanvas();
  fresh(c);
  document.documentElement.dataset.motion = 'reduced';
  magic.clapExplosion({ x: 0.5, y: 0.5 }, 1);
  const n = magic.particles.length;
  assert('réduit : clap ≤ 20 % (≤ 4 particules)', n >= 1 && n <= 4, `n=${n}`);
  magic.particles = [];
  magic.trail({ x: 0.5, y: 0.5 }, 3, 'arm');
  magic.dust([{ x: 0.5, y: 0.5 }], 'arm', 1);
  assert('réduit : aucune traînée/poussière', magic.particles.length === 0, `len=${magic.particles.length}`);
  magic.callout({ x: 0.5, y: 0.5 }, 'STATIQUE', '#fff', 'st');
  const co = magic.callouts[magic.callouts.length - 1];
  const y0 = co.y;
  co.update(co.born + 300, 1);
  assert('réduit : callout statique (ni pop ni flottement)', co.scale === 1 && co.y === y0,
    `scale=${co.scale} dy=${co.y - y0}`);
  document.documentElement.dataset.motion = 'full';
}

/* --- AUD-09 : prefers-reduced-motion système --- */
{
  const c = makeCanvas();
  fresh(c);
  window.matchMedia = (q) => ({ matches: /prefers-reduced-motion:\s*reduce/.test(q) });
  magic.trail({ x: 0.5, y: 0.5 }, 3, 'arm');
  assert('prefers-reduced-motion : pas de traînée', magic.particles.length === 0, `len=${magic.particles.length}`);
  window.matchMedia = (q) => ({ matches: false && q });
  magic._rmMql = null; // la requête système peut changer : relue
}

/* --- AUD-14 : réinitialisation du suivi inter-frame --- */
{
  const c = makeCanvas();
  fresh(c);
  const dirty = () => {
    magic._prev = { 0: { x: 1, y: 1 } };
    magic._procT = 1234;
    magic._prevClapDistN = 0.3;
    magic._prevHipX = 0.5;
    magic._prevHipVx = 0.01;
    magic._lastClapT = 99;
    magic._lastHipJetT = 99;
  };
  const isClean = () => Object.keys(magic._prev).length === 0 && magic._procT === 0
    && magic._prevClapDistN === undefined && magic._prevHipX === undefined
    && magic._prevHipVx === undefined && magic._lastClapT === -1e9 && magic._lastHipJetT === -1e9;
  dirty();
  magic.resetSmooth();
  assert('resetSmooth() remet tout le suivi à zéro', isClean(), JSON.stringify({ p: magic._prev, t: magic._procT }));
  dirty();
  magic.clear();
  assert('clear() remet tout le suivi à zéro', isClean(), JSON.stringify({ p: magic._prev, t: magic._procT, d: magic._prevClapDistN }));
}

/* --- AUD-15 : écouteurs de contexte posés une seule fois --- */
{
  magic.setEnabled(false);
  const c1 = makeCanvas();
  magic.attach(c1);
  magic.attach(c1);
  assert('attach ×2 même canvas → 2 écouteurs (lost + restored)', c1.listeners.add === 2, `add=${c1.listeners.add}`);
  const c2 = makeCanvas();
  magic.attach(c2);
  assert('changement de canvas → écouteurs retirés de l’ancien', c1.listeners.remove === 2, `remove=${c1.listeners.remove}`);
  assert('nouveau canvas → 2 écouteurs', c2.listeners.add === 2, `add=${c2.listeners.add}`);
}

/* --- AUD-18 : plus de couleurs néon héritées --- */
{
  const src = readFileSync(new URL('../modules/magic.js', import.meta.url), 'utf8');
  const neon = ['#00FF41', '#A855F7', '#FB7185', '#38BDF8'].filter((h) => src.toUpperCase().includes(h));
  assert('aucune couleur néon héritée dans magic.js', neon.length === 0, neon.join(','));
}

magic.setEnabled(false);
console.log(`\nRÉSULTAT : ${passed} OK, ${failed} FAIL`);
if (failed) process.exit(1);
