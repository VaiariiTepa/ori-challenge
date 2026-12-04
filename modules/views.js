/* ============================================================
   ORI-CHALLENGE — VIEWS (Feature 5 : Stats + Historique UI)
   Rendu des écrans Stats (overview, chart, succès) et gestion
   de l'export. Le rendu de l'historique vit dans history.js.
   ============================================================ */

import { router } from './router.js';
import {
  records, streak, totalTime, avgPerMode, progression, achievements, downloadCSV, masteryLevel, metricChoices
} from './stats.js';
import { renderHistory, renderFilters } from './history.js';
import { getHistory, getProgress } from './storage.js';
import { state } from './state.js';
import { renderConfig } from './challenge.js';
import { renderChoicePills, rememberControlFocus } from './ui-controls.js';
import { formatScore, clearActiveChallenge } from './vs-challenge.js';
import { COUNTING_METRIC_VERSION, FUN_METRIC_VERSION } from './measurement-version.js';

const $ = (s) => document.querySelector(s);

let currentRange = 7;
let currentMetricId = null;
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
  const hasDetails = getHistory().length > 0;
  const progress = getProgress();
  // Supprimer un détail de session conserve les cumuls. Seule une remise à
  // zéro globale doit ramener un profil pratiquant à l'état « première danse ».
  const hasProgress = [progress.totalSessions, progress.xp, progress.totalDuration, progress.bestStreak].some((value) => value > 0)
    || Object.values(progress.records || {}).some((value) => value > 0)
    || (progress.achievements || []).length > 0;
  const empty = !hasDetails && !hasProgress;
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
  const incompleteTime = progress.durationIncomplete === true;
  const avg = avgPerMode();
  const ml = masteryLevel();
  if (headline) headline.textContent = !hasDetails ? 'Tes repères sont conservés' : str > 1 ? `${str} jours d’élan` : 'Tu progresses';
  if (summary) summary.textContent = `${incompleteTime ? 'Au moins ' + fmtTime(time) + ' de pratique enregistrée' : 'Tu as dansé ' + fmtTime(time) + ' au total'}.${!hasDetails ? ' Aucun détail de session n’est conservé ; les totaux et records restent disponibles.' : ''} Ces repères décrivent ta pratique dans l’application, pas ta maîtrise artistique du ’ori.`;

  el.innerHTML = `
    <div class="stats-card highlight">
      <div class="stats-card-label">Série</div>
      <div class="stats-card-value">${hasDetails ? `${str} <span class="stats-card-unit">${str > 1 ? 'jours' : 'jour'}</span>` : '<span class="stats-card-unit">Détails indisponibles</span>'}</div>
    </div>
    <div class="stats-card level">
      <div class="stats-card-label">Pratique dans l’app</div>
      <div class="stats-card-value">${ml.level.icon} ${ml.level.label}</div>
      <div class="level-bar"><span style="width:${ml.progress}%"></span></div>
    </div>
    <div class="stats-card">
      <div class="stats-card-label">${incompleteTime ? 'Temps connu (minimum)' : 'Temps dansé cumulé'}</div>
      <div class="stats-card-value">${fmtTime(time)}</div>
    </div>
    <div class="stats-card">
      <div class="stats-card-label">Record Sprint · 15 s · Standard · v${COUNTING_METRIC_VERSION}</div>
      <div class="stats-card-value">${rec.challenge || 0} <span class="stats-card-unit">fa’arapu</span></div>
    </div>
    <div class="stats-card">
      <div class="stats-card-label">Record Fun · 30 s · v${FUN_METRIC_VERSION}</div>
      <div class="stats-card-value">${rec.fun || 0} <span class="stats-card-unit">pts</span></div>
    </div>
    <div class="stats-card">
      <div class="stats-card-label">Record Rythmé · 30 s · v${COUNTING_METRIC_VERSION}</div>
      <div class="stats-card-value">${rec.rythme || 0} <span class="stats-card-unit">fa’arapu</span></div>
    </div>
    <div class="stats-card">
      <div class="stats-card-label">Moy. Sprint · 15 s · Standard · v${COUNTING_METRIC_VERSION}</div>
      <div class="stats-card-value">${hasDetails ? avg.challenge || 0 : '<span class="stats-card-unit">Détails indisponibles</span>'}</div>
    </div>
  `;
}

function renderRange() {
  renderChoicePills($('#stats-range'),
    [7, 30, 90].map((r) => ({ value: r, label: `${r} jours` })),
    (r) => currentRange === r,
    (r) => { currentRange = r; renderRange(); renderChart(); });
}

function renderMetricChoices() {
  const options = metricChoices();
  if (!options.some((option) => option.id === currentMetricId)) currentMetricId = options[0]?.id || null;
  const select = $('#stats-metric');
  if (select) {
    select.replaceChildren();
    for (const item of options) {
      const option = document.createElement('option');
      option.value = item.id;
      option.textContent = item.label;
      option.selected = item.id === currentMetricId;
      select.appendChild(option);
    }
    select.disabled = options.length === 0;
  }
  return options.find((option) => option.id === currentMetricId) || null;
}

function renderChartText(data, metric) {
  const summary = $('#stats-chart-summary');
  const table = $('#stats-data-table');
  const observed = data.filter((day) => day.sessions > 0);
  const unit = metric?.unit || 'score';
  const sessions = observed.reduce((sum, day) => sum + day.sessions, 0);
  if (summary) {
    if (!observed.length) summary.textContent = metric
      ? `${metric.label}. Aucune session terminée pour ces conditions sur cette période.`
      : 'Aucun détail de session terminée conservé pour tracer la progression.';
    else {
      const first = observed[0], last = observed[observed.length - 1];
      summary.textContent = `${metric.label}. ${sessions} session${sessions > 1 ? 's' : ''} terminée${sessions > 1 ? 's' : ''}, ${observed.length} jour${observed.length > 1 ? 's' : ''} de pratique sur ${currentRange} jours. Moyenne journalière : ${formatScore(first.score, metric.metric, 2)} ${unit} le ${first.date}, ${formatScore(last.score, metric.metric, 2)} ${unit} le ${last.date}. Les jours sans session ne sont pas des scores nuls. Dates de Tahiti.`;
    }
  }
  if (!table) return;
  const caption = table.querySelector('caption');
  if (caption) caption.textContent = metric ? `${metric.label} — moyennes journalières, dates de Tahiti` : 'Données de progression';
  const body = table.querySelector('tbody');
  body.replaceChildren();
  for (const day of data) {
    const row = document.createElement('tr');
    const date = document.createElement('th');
    date.scope = 'row';
    date.textContent = day.date;
    const score = document.createElement('td');
    score.textContent = day.sessions ? `${formatScore(day.score, metric?.metric, 2)} ${unit}` : 'Aucune session';
    const count = document.createElement('td');
    count.textContent = String(day.sessions);
    row.append(date, score, count);
    body.appendChild(row);
  }
}

function renderChart() {
  const canvas = $('#stats-canvas');
  if (!canvas) return;
  const metric = renderMetricChoices();
  const data = progression(currentRange, metric?.key || null, metric?.version ?? null, metric?.boostMultiplier);
  renderChartText(data, metric);
  canvas.setAttribute('aria-label', metric ? `Moyenne journalière : ${metric.label}` : 'Aucune donnée de progression');
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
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
  const max = Math.max(metric?.metric === 'peak' ? 1 : 10, ...data.map((d) => d.score ?? 0));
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
    const val = max - (max * i) / 2;
    ctx.fillText(formatScore(val, metric?.metric), 2, y + 3);
  }

  // Ligne + aire
  ctx.beginPath();
  let penDown = false;
  data.forEach((d, i) => {
    if (!d.sessions) { penDown = false; return; }
    const x = pad.l + (i / (n - 1)) * iw;
    const y = pad.t + ih - (d.score / max) * ih;
    if (!penDown) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
    penDown = true;
  });
  ctx.strokeStyle = cssVar('--secondary') || '#FB7185';
  ctx.lineWidth = 2.5;
  ctx.lineJoin = 'round';
  ctx.stroke();

  // Points
  data.forEach((d, i) => {
    if (!d.sessions) return;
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

  const restoreFocus = rememberControlFocus(el);
  el.innerHTML = '';
  const unlockedIds = new Set(ach.unlocked.map((item) => item.id));
  for (const achievement of [...ach.unlocked, ...ach.locked]) {
    const unlocked = unlockedIds.has(achievement.id);
    const button = document.createElement('button');
    button.type = 'button';
    button.className = `ach ${unlocked ? 'unlocked' : 'locked'}`;
    button.dataset.value = achievement.id;
    button.setAttribute('aria-label', `${achievement.label} — ${unlocked ? 'Acquis' : 'À débloquer'}. ${achievement.desc}`);
    button.setAttribute('aria-controls', 'stats-ach-detail');
    button.setAttribute('aria-expanded', 'false');
    button.textContent = unlocked ? achievement.icon : '🔒';
    button.addEventListener('click', () => {
      el.querySelectorAll('button').forEach((item) => item.setAttribute('aria-expanded', String(item === button)));
      const detail = $('#stats-ach-detail');
      if (detail) {
        detail.hidden = false;
        detail.textContent = `${achievement.icon} ${achievement.label} — ${unlocked ? 'Acquis' : 'À débloquer'} : ${achievement.desc}.`;
      }
    });
    el.appendChild(button);
  }
  restoreFocus();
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
  $('#stats-metric')?.addEventListener('change', (event) => {
    currentMetricId = event.target.value;
    renderChart();
  });
  document.addEventListener('ori-data-changed', () => {
    if (router.current === 'stats') { renderOverview(); renderChart(); renderAchievements(); }
  });
  window.addEventListener('resize', () => { if (router.current === 'stats') renderChart(); });
  // NB : #history-back est lié dans history.js (initHistory) — pas de doublon ici.
  $('#stats-back')?.addEventListener('click', () => router.back());
  $('#stats-export')?.addEventListener('click', () => downloadCSV());
  $('#stats-empty-start')?.addEventListener('click', () => {
    clearActiveChallenge();
    state.selectMode('challenge');
    renderConfig(); // MOD-14 : même préparation que history.js (CTA, record, pills)
    router.show('config', { transition: 'forward' });
  });
}

export { initViews, openStats, openHistory };
