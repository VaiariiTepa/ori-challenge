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

/* ---------- 2. Compteur Odomètre Animé ---------- */

let scoreAnimRaf = null;

function animateScore(target, isDecimal = false, durationMs = 800) {
  const el = $('#result-score');
  if (!el) return;

  if (scoreAnimRaf) {
    cancelAnimationFrame(scoreAnimRaf);
    scoreAnimRaf = null;
  }

  const startValue = 0;
  const endValue = Number(target) || 0;
  const startTime = performance.now();

  function tick(now) {
    const elapsed = now - startTime;
    const progress = Math.min(1, elapsed / durationMs);
    // Courbe d'accélération puis fort ralentissement (easeOutCubic)
    const ease = 1 - Math.pow(1 - progress, 3);
    const current = startValue + (endValue - startValue) * ease;

    el.textContent = isDecimal ? current.toFixed(1) : String(Math.round(current));

    if (progress < 1) {
      scoreAnimRaf = requestAnimationFrame(tick);
    } else {
      el.textContent = isDecimal ? endValue.toFixed(1) : String(Math.round(endValue));
      scoreAnimRaf = null;
      triggerHaptic(20); // Petit kick haptique à l'arrivée
    }
  }

  scoreAnimRaf = requestAnimationFrame(tick);
}

/* ---------- 3. Grade Arcade & Célébration Tiare ---------- */

function triggerTiareCelebration() {
  const host = $('#screen-result');
  if (!host) return;

  const container = document.createElement('div');
  container.className = 'tiare-celebration';
  host.appendChild(container);

  const emojis = ['🌺', '🌸', '🌼', '✨', '🌴'];
  for (let i = 0; i < 28; i++) {
    const el = document.createElement('span');
    el.className = 'tiare-petal';
    el.textContent = emojis[i % emojis.length];
    el.style.left = `${Math.random() * 95}%`;
    el.style.animationDelay = `${Math.random() * 0.8}s`;
    el.style.animationDuration = `${2 + Math.random() * 1.8}s`;
    el.style.fontSize = `${18 + Math.random() * 22}px`;
    container.appendChild(el);
  }

  setTimeout(() => {
    container.remove();
  }, 4000);
}

function renderArcadeRank(sessionData) {
  const rank = arcadeRank(sessionData);
  const wrap = $('#result-rank-wrap');
  const stamp = $('#result-rank-stamp');
  const title = $('#result-rank-title');

  if (!wrap || !stamp || !title) return;

  wrap.classList.remove('hidden');
  stamp.textContent = rank.rank;
  stamp.style.color = rank.color;
  stamp.style.borderColor = rank.color;
  stamp.style.boxShadow = `0 0 25px ${rank.glow}, inset 0 0 15px ${rank.glow}`;
  title.textContent = rank.title;
  title.style.color = rank.color;

  // Réinitialise l'animation du tampon
  stamp.classList.remove('stamp-animate');
  void stamp.offsetWidth; // Force reflow
  stamp.classList.add('stamp-animate');

  // Déclenche la célébration florale si S+ ou Record battu
  if (rank.rank === 'S+' || sessionData.recordBreak) {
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
    text = '⚡ TAMURE LEGEND !';
    badgeClass = 'combo-tier-3';
    stageClass = 'stage-legend';
  } else if (count >= 25 || cadence >= 2.8) {
    tier = 2;
    text = '🔥 EN FEU !';
    badgeClass = 'combo-tier-2';
    stageClass = 'stage-on-fire';
  } else if (count >= 10 || cadence >= 2.0) {
    tier = 1;
    text = '✨ BON TEMPO !';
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
