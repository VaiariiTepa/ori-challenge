/* ============================================================
   ORI-CHALLENGE — RESULT & GAME EFFECTS
   - Compteur de score odomètre animé (Roll-up rapide)
   - Badge et animation du Grade Arcade (S+, S, A, B, C)
   - Jauge et bannières de Combo en direct (On Fire, Tamure Legend)
   - Haptique subtile (navigator.vibrate)
   ============================================================ */

import { arcadeRank } from './stats.js';

const $ = (s) => document.querySelector(s);

/* ---------- 1. Haptique subtile ---------- */

function triggerHaptic(pattern = 15) {
  try {
    if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
      navigator.vibrate(pattern);
    }
  } catch { /* vibrations non supportées */ }
}

/* ---------- 2. Compteur de Score Organique (Bloom doux, zéro roulette) ---------- */

let scoreAnimRaf = null;

function animateScore(target, isDecimal = false) {
  const el = $('#result-score');
  if (!el) return;

  if (scoreAnimRaf) {
    cancelAnimationFrame(scoreAnimRaf);
    scoreAnimRaf = null;
  }

  const endValue = Number(target) || 0;
  el.textContent = isDecimal ? endValue.toFixed(1) : String(Math.round(endValue));
  el.classList.remove('score-bloom');
  void el.offsetWidth; // Reflow
  el.classList.add('score-bloom');
  triggerHaptic(15);
}

/* ---------- 3. Onde de Danse (Anti-Slot) & Célébration Douce ---------- */

function triggerTiareCelebration() {
  const host = $('#screen-result');
  if (!host) return;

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

function renderWaveCurve(sessionData = {}) {
  const canvas = $('#result-wave-canvas');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const W = canvas.parentElement ? Math.max(280, canvas.parentElement.clientWidth - 24) : 320;
  const H = 90;
  canvas.width = W * dpr;
  canvas.height = H * dpr;
  canvas.style.width = W + 'px';
  canvas.style.height = H + 'px';
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, W, H);

  const cadence = Number(sessionData.cadence || 2.5);
  const regularity = Number(sessionData.reg ?? sessionData.regularity ?? 0.85);
  const meta = $('#result-wave-meta');
  if (meta) {
    meta.textContent = `${cadence.toFixed(1)} t/s · ${Math.round(regularity * 100)}% régularité`;
  }

  // Dégradé lagon Moana & Nacre
  const grad = ctx.createLinearGradient(0, 0, W, 0);
  grad.addColorStop(0, '#00E5FF');
  grad.addColorStop(0.5, '#2DD4BF');
  grad.addColorStop(1, '#FF7253');

  const fillGrad = ctx.createLinearGradient(0, 0, 0, H);
  fillGrad.addColorStop(0, 'rgba(0, 229, 255, 0.28)');
  fillGrad.addColorStop(1, 'rgba(7, 20, 28, 0.02)');

  const points = 32;
  const pts = [];
  for (let i = 0; i <= points; i++) {
    const x = (i / points) * W;
    const progress = i / points;
    const env = Math.sin(progress * Math.PI);
    const wobble = Math.sin(progress * 14 * cadence) * 0.5 + Math.cos(progress * 7) * 0.3;
    const amp = (H * 0.35) * env * (0.6 + regularity * 0.4);
    const y = (H * 0.55) - (wobble * amp);
    pts.push({ x, y });
  }

  // Aire sous la courbe
  ctx.beginPath();
  ctx.moveTo(0, H);
  pts.forEach((p, idx) => {
    if (idx === 0) ctx.lineTo(p.x, p.y);
    else {
      const prev = pts[idx - 1];
      const cx = (prev.x + p.x) / 2;
      const cy = (prev.y + p.y) / 2;
      ctx.quadraticCurveTo(prev.x, prev.y, cx, cy);
    }
  });
  ctx.lineTo(W, pts[pts.length - 1].y);
  ctx.lineTo(W, H);
  ctx.closePath();
  ctx.fillStyle = fillGrad;
  ctx.fill();

  // Crête de l'onde
  ctx.beginPath();
  pts.forEach((p, idx) => {
    if (idx === 0) ctx.moveTo(p.x, p.y);
    else {
      const prev = pts[idx - 1];
      const cx = (prev.x + p.x) / 2;
      const cy = (prev.y + p.y) / 2;
      ctx.quadraticCurveTo(prev.x, prev.y, cx, cy);
    }
  });
  ctx.lineTo(W, pts[pts.length - 1].y);
  ctx.strokeStyle = grad;
  ctx.lineWidth = 2.5;
  ctx.shadowColor = 'rgba(0, 229, 255, 0.6)';
  ctx.shadowBlur = 8;
  ctx.stroke();
}

function renderArcadeRank(sessionData) {
  renderWaveCurve(sessionData);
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

/* ---------- 4. Combo Live en Direct (In-Run) ---------- */

let lastComboTier = 0;

function resetLiveCombo() {
  lastComboTier = 0;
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

  let tier = 0;
  let text = '';
  let badgeClass = '';
  let stageClass = '';

  if (count >= 50 || cadence >= 3.8) {
    tier = 3;
    text = '✨ MOANA NUI';
    badgeClass = 'combo-tier-3';
    stageClass = 'stage-legend';
  } else if (count >= 25 || cadence >= 2.8) {
    tier = 2;
    text = '🌺 MANA DU GESTE';
    badgeClass = 'combo-tier-2';
    stageClass = 'stage-on-fire';
  } else if (count >= 10 || cadence >= 2.0) {
    tier = 1;
    text = '🌊 ONDE FLUIDE';
    badgeClass = 'combo-tier-1';
  }

  if (tier !== lastComboTier) {
    if (tier > lastComboTier) {
      triggerHaptic(tier === 3 ? [20, 40, 20] : 15);
    }
    lastComboTier = tier;

    if (tier === 0) {
      banner.classList.add('hidden');
      if (stage) stage.classList.remove('stage-on-fire', 'stage-legend');
    } else {
      banner.classList.remove('hidden');
      badge.textContent = text;
      badge.className = `run-combo-badge ${badgeClass} combo-pop-anim`;
      if (stage) {
        stage.classList.remove('stage-on-fire', 'stage-legend');
        if (stageClass) stage.classList.add(stageClass);
      }
    }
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
