/* ============================================================
   ORI-CHALLENGE — VIEWS (Feature 5 : Stats + Historique UI)
   Rendu des écrans Stats (overview, chart, succès) et gestion
   de l'export. Le rendu de l'historique vit dans history.js.
   ============================================================ */

import { router } from './router.js';
import {
  records, streak, totalTime, avgPerMode, progression, achievements, downloadCSV, masteryLevel
} from './stats.js';
import { renderHistory, renderFilters } from './history.js';
import { getHistory } from './storage.js';
import { state } from './state.js';
import { renderConfig } from './challenge.js';

const $ = (s) => document.querySelector(s);

let currentRange = 7;
const CHART_HEIGHT = 140;          // hauteur CSS du graphique de progression
const CHART_FALLBACK_WIDTH = 300;  // largeur si le conteneur n'est pas encore mesurable

/** Lit une variable CSS du design system — les canvas n'acceptent pas var(). */
function cssVar(name) {
  const v = getComputedStyle(document.documentElement).getPropertyValue(name);
  return (v || '').trim();
}

/* ---------- Rendu ---------- */

function fmtTime(ms) {
  const s = Math.round(ms / 1000);
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  const rs = s % 60;
  return `${m}min ${rs}s`;
}

function renderOverview() {
  const el = $('#stats-overview');
  if (!el) return;
  const empty = getHistory().length === 0;
  const screen = $('#screen-stats');
  const emptyState = $('#stats-empty');
  const headline = $('#stats-progress-title');
  const summary = $('#stats-progress-summary');
  screen?.classList.toggle('stats-is-empty', empty);
  emptyState?.classList.toggle('hidden', !empty);
  if (empty) {
    if (headline) headline.textContent = 'Ta progression commence ici';
    if (summary) summary.textContent = 'Une première danse suffit pour créer ton repère.';
    el.innerHTML = '';
    return;
  }
  const rec = records();
  const str = streak();
  const time = totalTime();
  const avg = avgPerMode();
  const ml = masteryLevel();
  if (headline) headline.textContent = str > 1 ? `${str} jours d’élan` : 'Tu progresses';
  if (summary) summary.textContent = `Tu as dansé ${fmtTime(time)}. ${ml.level.label} est à portée de hanches.`;

  el.innerHTML = `
    <div class="stats-card highlight">
      <div class="stats-card-label">Série</div>
      <div class="stats-card-value">${str} <span class="stats-card-unit">${str > 1 ? 'jours' : 'jour'}</span></div>
    </div>
    <div class="stats-card level">
      <div class="stats-card-label">Maîtrise</div>
      <div class="stats-card-value">${ml.level.icon} ${ml.level.label}</div>
      <div class="level-bar"><span style="width:${ml.progress}%"></span></div>
    </div>
    <div class="stats-card">
      <div class="stats-card-label">Temps dansé</div>
      <div class="stats-card-value">${fmtTime(time)}</div>
    </div>
    <div class="stats-card">
      <div class="stats-card-label">Record Challenge</div>
      <div class="stats-card-value">${rec.challenge || 0}</div>
    </div>
    <div class="stats-card">
      <div class="stats-card-label">Record Fun</div>
      <div class="stats-card-value">${rec.fun || 0} <span class="stats-card-unit">pts</span></div>
    </div>
    <div class="stats-card">
      <div class="stats-card-label">Record Rythmé</div>
      <div class="stats-card-value">${rec.rythme || 0}</div>
    </div>
    <div class="stats-card">
      <div class="stats-card-label">Moy. Challenge</div>
      <div class="stats-card-value">${avg.challenge || 0}</div>
    </div>
  `;
}

function renderRange() {
  const wrap = $('#stats-range');
  if (!wrap) return;
  wrap.innerHTML = '';
  for (const r of [7, 30, 90]) {
    const selected = currentRange === r;
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'pill' + (selected ? ' selected' : '');
    b.setAttribute('aria-pressed', String(selected)); // UI-08
    b.setAttribute('aria-label', `${r} jours`);
    b.textContent = `${r}j`;
    b.addEventListener('click', () => {
      currentRange = r;
      renderRange();
      renderChart();
    });
    wrap.appendChild(b);
  }
}

function renderChart() {
  const canvas = $('#stats-canvas');
  if (!canvas) return;
  const data = progression(currentRange);
  const ctx = canvas.getContext('2d');
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  // UI-09 : largeur de CONTENU réelle du parent (clientWidth − padding). Avant,
  // un minimum forcé de 300 px + `width: 100%` étirait/écrasait le dessin dès
  // que le conteneur ne faisait pas exactement cette largeur.
  const parent = canvas.parentElement;
  const cs = getComputedStyle(parent);
  const inner = parent.clientWidth - (parseFloat(cs.paddingLeft) || 0) - (parseFloat(cs.paddingRight) || 0);
  const W = inner > 0 ? Math.floor(inner) : CHART_FALLBACK_WIDTH; // écran encore masqué
  const H = CHART_HEIGHT;
  canvas.width = Math.round(W * dpr);
  canvas.height = Math.round(H * dpr);
  canvas.style.width = W + 'px';
  canvas.style.height = H + 'px';
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, W, H);

  const pad = { l: 26, r: 10, t: 12, b: 20 };
  const iw = W - pad.l - pad.r;
  const ih = H - pad.t - pad.b;
  const max = Math.max(10, ...data.map((d) => d.score));
  const n = Math.max(2, data.length);

  // Axes / grille
  ctx.strokeStyle = cssVar('--border') || 'rgba(255,255,255,0.08)';
  ctx.fillStyle = cssVar('--text-muted') || '#A3A3A3';
  ctx.font = '10px JetBrains Mono, monospace';
  ctx.lineWidth = 1;
  for (let i = 0; i <= 2; i++) {
    const y = pad.t + (ih * i) / 2;
    ctx.beginPath();
    ctx.moveTo(pad.l, y);
    ctx.lineTo(W - pad.r, y);
    ctx.stroke();
    const val = Math.round(max - (max * i) / 2);
    ctx.fillText(String(val), 2, y + 3);
  }

  // Ligne + aire
  ctx.beginPath();
  data.forEach((d, i) => {
    const x = pad.l + (i / (n - 1)) * iw;
    const y = pad.t + ih - (d.score / max) * ih;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.strokeStyle = cssVar('--secondary') || '#FB7185';
  ctx.lineWidth = 2.5;
  ctx.lineJoin = 'round';
  ctx.stroke();

  // Points
  data.forEach((d, i) => {
    if (d.score <= 0) return;
    const x = pad.l + (i / (n - 1)) * iw;
    const y = pad.t + ih - (d.score / max) * ih;
    ctx.beginPath();
    ctx.arc(x, y, 3, 0, Math.PI * 2);
    ctx.fillStyle = cssVar('--primary') || '#E11D48';
    ctx.fill();
  });

  // X : premier / dernier
  ctx.fillText(data[0].date.slice(5), pad.l, H - 6);
  ctx.fillText(data[n - 1].date.slice(5), W - pad.r - 40, H - 6);
}

function renderAchievements() {
  const el = $('#stats-achievements');
  const pct = $('#stats-ach-pct');
  if (!el) return;
  const ach = achievements();
  if (pct) pct.textContent = `${ach.pct}%`;

  el.innerHTML = '';
  // Unlocked
  for (const a of ach.unlocked) {
    const b = document.createElement('div');
    b.className = 'ach unlocked';
    b.setAttribute('role', 'img');
    b.setAttribute('aria-label', a.label);
    b.title = a.label + ' — ' + a.desc;
    b.textContent = a.icon;
    el.appendChild(b);
  }
  // Locked
  const lockedCount = ach.total - ach.unlocked.length;
  for (let i = 0; i < lockedCount; i++) {
    const b = document.createElement('div');
    b.className = 'ach locked';
    b.textContent = '🔒';
    el.appendChild(b);
  }
}

/* ---------- Init ---------- */

function openStats(origin = null) {
  renderOverview();
  renderRange();
  renderAchievements();
  router.show('stats', { transition: 'morph', origin });
  // UI-09 : mesuré APRÈS affichage de l'écran (largeur de contenu réelle).
  renderChart();
}

function openHistory(origin = null) {
  renderFilters();
  renderHistory();
  router.show('history', { transition: 'morph', origin });
}

function initViews() {
  // NB : #history-back est lié dans history.js (initHistory) — pas de doublon ici.
  $('#stats-back')?.addEventListener('click', () => router.back());
  $('#stats-export')?.addEventListener('click', () => downloadCSV());
  $('#stats-empty-start')?.addEventListener('click', () => {
    state.selectMode('challenge');
    renderConfig(); // MOD-14 : même préparation que history.js (CTA, record, pills)
    router.show('config', { transition: 'forward' });
  });
}

export { initViews, openStats, openHistory };
