/* ============================================================
   ORI-CHALLENGE — RESULT & GAME EFFECTS
   - Score final : affichage direct + « bloom » doux (pas de roulette)
   - Onde de danse : profil INDICATIF d'effort dessiné à partir des
     vraies cadence/régularité (masqué si ces données manquent)
   - Célébration Tiare (pétales) sur record
   - Paliers de combo en direct (Onde fluide / Mana du geste /
     Moana nui) avec hystérésis
   - Haptique subtile (navigator.vibrate)
   ============================================================ */

import { triggerHaptic } from './haptics.js';

const $ = (s) => document.querySelector(s);

/* ---------- 2. Score organique (bloom doux, zéro roulette) ---------- */

function animateScore(target, isDecimal = false) {
  const el = $('#result-score');
  if (!el) return;
  const endValue = Number(target) || 0;
  el.textContent = isDecimal ? endValue.toFixed(1) : String(Math.round(endValue));
  el.classList.remove('score-bloom');
  void el.offsetWidth; // Reflow : relance l'animation CSS
  el.classList.add('score-bloom');
  triggerHaptic(15);
}

/* ---------- 3. Onde de danse & célébration douce ---------- */

function triggerTiareCelebration() {
  const host = $('#screen-result');
  if (!host) return;

  // Réduction des animations : aucune pétale (le score reste affiché).
  const reduce = document.documentElement.dataset.motion === 'reduced'
    || (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  if (reduce) return;

  const container = document.createElement('div');
  container.className = 'tiare-celebration';
  host.appendChild(container);

  const emojis = ['🌺', '🌸', '✨'];
  for (let i = 0; i < 8; i++) {
    const el = document.createElement('span');
    el.className = 'tiare-petal';
    el.textContent = emojis[i % emojis.length];
    el.style.left = `${15 + Math.random() * 70}%`;
    el.style.animationDelay = `${Math.random() * 0.4}s`;
    el.style.animationDuration = `${2.5 + Math.random() * 1.5}s`;
    el.style.fontSize = `${16 + Math.random() * 12}px`;
    container.appendChild(el);
  }

  setTimeout(() => {
    container.remove();
  }, 3500);
}

const WAVE_FALLBACK_HEIGHT = 90; // hauteur CSS de .result-wave-canvas
const WAVE_POINTS = 32;
/* Couleurs Moana & Nacre (repli si les variables CSS sont illisibles). */
const WAVE_LAGOON = '#00E5FF';  // --secondary
const WAVE_TEAL = '#2DD4BF';
const WAVE_CORAL = '#FF7253';   // --accent-text

let waveData = null;      // { cadence, regularity } réelles de la dernière session
let waveObserver = null;  // ResizeObserver du conteneur de la courbe
let waveObserved = null;
let waveResizeBound = false;

/** '#RRGGBB' → 'rgba(r, g, b, a)' ; null si non hexadécimal. */
function hexToRgba(hex, a) {
  const m = /^#([0-9a-f]{6})$/i.exec(String(hex).trim());
  if (!m) return null;
  const n = parseInt(m[1], 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
}

function cssColor(el, name, fallback) {
  try {
    if (typeof getComputedStyle === 'function') {
      const v = getComputedStyle(el).getPropertyValue(name).trim();
      if (v) return v;
    }
  } catch { /* style indisponible : repli */ }
  return fallback;
}

/** AUD-11 : uniquement des valeurs RÉELLES — null si cadence ou régularité
 *  manque (ex. mode Fun) : le bloc est alors masqué, rien n'est inventé. */
function readWaveData(s = {}) {
  const cadence = Number(s.cadence);
  const regRaw = s.reg ?? s.regularity;
  const regularity = regRaw === null || regRaw === undefined || regRaw === '' ? NaN : Number(regRaw);
  if (!Number.isFinite(cadence) || cadence <= 0 || !Number.isFinite(regularity)) return null;
  return { cadence, regularity: Math.max(0, Math.min(1, regularity)) };
}

/** Dessine la courbe à la taille RÉELLE du canvas (largeur de contenu CSS) ;
 *  ne fait rien tant que le conteneur n'est pas mesuré (écran masqué) —
 *  le ResizeObserver redessinera dès qu'il aura une taille. */
function drawWave(canvas) {
  if (!waveData || !canvas) return;
  const W = Math.round(canvas.clientWidth || 0);
  const H = Math.round(canvas.clientHeight || 0) || WAVE_FALLBACK_HEIGHT;
  if (W <= 0) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const pw = Math.round(W * dpr);
  const ph = Math.round(H * dpr);
  if (canvas.width !== pw) canvas.width = pw;
  if (canvas.height !== ph) canvas.height = ph;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, W, H);

  const { cadence, regularity } = waveData;
  const lagoon = cssColor(canvas, '--secondary', WAVE_LAGOON);
  const coral = cssColor(canvas, '--accent-text', WAVE_CORAL);

  // Dégradé lagon Moana & Nacre
  const grad = ctx.createLinearGradient(0, 0, W, 0);
  grad.addColorStop(0, lagoon);
  grad.addColorStop(0.5, WAVE_TEAL);
  grad.addColorStop(1, coral);

  const fillGrad = ctx.createLinearGradient(0, 0, 0, H);
  fillGrad.addColorStop(0, hexToRgba(lagoon, 0.28) || hexToRgba(WAVE_LAGOON, 0.28));
  fillGrad.addColorStop(1, 'rgba(7, 20, 28, 0.02)');

  // Profil indicatif : enveloppe en cloche, ondulation liée à la cadence,
  // amplitude liée à la régularité (ce n'est pas un tracé image par image).
  const pts = [];
  for (let i = 0; i <= WAVE_POINTS; i++) {
    const progress = i / WAVE_POINTS;
    const x = progress * W;
    const env = Math.sin(progress * Math.PI);
    const wobble = Math.sin(progress * 14 * cadence) * 0.5 + Math.cos(progress * 7) * 0.3;
    const amp = (H * 0.35) * env * (0.6 + regularity * 0.4);
    pts.push({ x, y: (H * 0.55) - (wobble * amp) });
  }

  const tracePath = () => {
    pts.forEach((p, idx) => {
      if (idx === 0) return;
      const prev = pts[idx - 1];
      ctx.quadraticCurveTo(prev.x, prev.y, (prev.x + p.x) / 2, (prev.y + p.y) / 2);
    });
    ctx.lineTo(W, pts[pts.length - 1].y);
  };

  // Aire sous la courbe
  ctx.beginPath();
  ctx.moveTo(0, H);
  ctx.lineTo(pts[0].x, pts[0].y);
  tracePath();
  ctx.lineTo(W, H);
  ctx.closePath();
  ctx.fillStyle = fillGrad;
  ctx.fill();

  // Crête de l'onde
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  tracePath();
  ctx.strokeStyle = grad;
  ctx.lineWidth = 2.5;
  ctx.shadowColor = hexToRgba(lagoon, 0.6) || hexToRgba(WAVE_LAGOON, 0.6);
  ctx.shadowBlur = 8;
  ctx.stroke();
  ctx.shadowBlur = 0;
}

/** AUD-10 : redessin quand le conteneur obtient/change de taille. */
function observeWave(canvas) {
  const host = canvas.parentElement || canvas;
  const RO = typeof window !== 'undefined' ? window.ResizeObserver : undefined;
  if (typeof RO === 'function') {
    if (!waveObserver) {
      waveObserver = new RO(() => drawWave($('#result-wave-canvas')));
    }
    if (waveObserved !== host) {
      try { waveObserver.disconnect(); } catch { /* ignore */ }
      waveObserver.observe(host);
      waveObserved = host;
    }
  } else if (!waveResizeBound && typeof window?.addEventListener === 'function') {
    window.addEventListener('resize', () => drawWave($('#result-wave-canvas')), { passive: true });
    waveResizeBound = true;
  }
}

function renderWaveCurve(sessionData = {}) {
  const canvas = $('#result-wave-canvas');
  const wrap = $('#result-wave-wrap') || canvas?.parentElement || null;
  const meta = $('#result-wave-meta');
  waveData = readWaveData(sessionData);
  if (!waveData) {
    wrap?.classList.add('hidden');
    return;
  }
  wrap?.classList.remove('hidden');
  const cadenceTxt = waveData.cadence.toFixed(1);
  const pct = Math.round(waveData.regularity * 100);
  if (meta) meta.textContent = `Profil indicatif · ${cadenceTxt} t/s · ${pct} % régularité`;
  if (!canvas) return;
  canvas.setAttribute?.('aria-label',
    `Profil indicatif d'effort (illustration, pas une mesure image par image) : cadence moyenne ${cadenceTxt} tours par seconde, régularité ${pct} %`);
  if (canvas.style?.width) canvas.style.width = ''; // la largeur vient du CSS (100 %)
  observeWave(canvas);
  drawWave(canvas);
}

/** Effets de l'écran résultat : onde de danse + célébration sur record.
 *  (Nom historique conservé : plus aucun grade arcade n'est affiché.) */
function renderArcadeRank(sessionData) {
  renderWaveCurve(sessionData || {});
  if (sessionData && sessionData.recordBreak) {
    triggerTiareCelebration();
  }
}

function renderCoach(sessionData) {
  const title = $('#result-coach-title');
  const text = $('#result-coach-text');
  const icon = $('#result-coach-icon');
  if (!title || !text || !icon) return;
  const regularity = Number(sessionData.reg ?? sessionData.regularity ?? 0);
  if (sessionData.recordBreak) {
    icon.textContent = '🏆'; title.textContent = 'Nouveau repère';
    text.textContent = 'Tu viens de battre ton record. Rejoue pour ancrer ce rythme.';
  } else if (regularity >= 0.78) {
    icon.textContent = '🌊'; title.textContent = 'Très belle régularité';
    text.textContent = 'Garde cette fluidité et essaie une durée un peu plus longue.';
  } else if (sessionData.mode === 'fun') {
    icon.textContent = '✨'; title.textContent = 'Belle énergie';
    text.textContent = 'Varie encore tes gestes à la prochaine danse pour faire monter le score.';
  } else {
    icon.textContent = '🌺'; title.textContent = 'Un pas à la fois';
    text.textContent = 'Rejoue en cherchant un cercle plus ample et plus régulier.';
  }
}

/* ---------- 4. Combo live en direct (in-run) ---------- */

/* AUD-19 : aucun palier avant COMBO_MIN_HITS fa'arapu (la cadence brute est
   instable en début de run : 1 hit en 0,4 s = 2,5 t/s) ; rétrogradation
   seulement sous COMBO_DEMOTE_RATIO × seuil (hystérésis) ; pop + vibration
   uniquement pour un palier jamais atteint pendant ce run. */
const COMBO_MIN_HITS = 10;
const COMBO_DEMOTE_RATIO = 0.85;
const COMBO_TIERS = [ // du plus haut au plus bas
  { tier: 3, count: 50, cadence: 3.8, text: '✨ MOANA NUI', badgeClass: 'combo-tier-3', stageClass: 'stage-legend', haptic: [20, 40, 20] },
  { tier: 2, count: 25, cadence: 2.8, text: '🌺 MANA DU GESTE', badgeClass: 'combo-tier-2', stageClass: 'stage-on-fire', haptic: 15 },
  { tier: 1, count: 10, cadence: 2.0, text: '🌊 ONDE FLUIDE', badgeClass: 'combo-tier-1', stageClass: '', haptic: 15 }
];

let lastComboTier = 0;
let maxComboTier = 0;

function comboTier(count, cadence, ratio) {
  if (!(count >= COMBO_MIN_HITS)) return 0;
  const cad = Number.isFinite(cadence) ? cadence : 0;
  for (const t of COMBO_TIERS) {
    if (count >= t.count || cad >= t.cadence * ratio) return t.tier;
  }
  return 0;
}

function resetLiveCombo() {
  lastComboTier = 0;
  maxComboTier = 0;
  const banner = $('#run-combo-banner');
  const stage = $('#run-stage');
  if (banner) banner.classList.add('hidden');
  if (stage) {
    stage.classList.remove('stage-on-fire', 'stage-legend');
  }
}

function updateLiveCombo({ count = 0, cadence = 0 }) {
  const banner = $('#run-combo-banner');
  const badge = $('#run-combo-badge');
  const stage = $('#run-stage');
  if (!banner || !badge) return;

  const up = comboTier(count, cadence, 1);
  const hold = comboTier(count, cadence, COMBO_DEMOTE_RATIO);
  let tier = lastComboTier;
  if (up > lastComboTier) tier = up;
  else if (hold < lastComboTier) tier = hold;
  if (tier === lastComboTier) return;

  const isNewHigh = tier > maxComboTier;
  lastComboTier = tier;

  if (tier === 0) {
    banner.classList.add('hidden');
    if (stage) stage.classList.remove('stage-on-fire', 'stage-legend');
    return;
  }
  const def = COMBO_TIERS.find((t) => t.tier === tier);
  if (isNewHigh) {
    maxComboTier = tier;
    triggerHaptic(def.haptic);
  }
  banner.classList.remove('hidden');
  badge.textContent = def.text;
  badge.className = `run-combo-badge ${def.badgeClass}${isNewHigh ? ' combo-pop-anim' : ''}`;
  if (stage) {
    stage.classList.remove('stage-on-fire', 'stage-legend');
    if (def.stageClass) stage.classList.add(def.stageClass);
  }
}

export {
  animateScore,
  renderArcadeRank,
  renderCoach,
  resetLiveCombo,
  updateLiveCombo,
  triggerHaptic,
  triggerTiareCelebration
};
