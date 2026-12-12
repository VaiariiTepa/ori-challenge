import assert from 'node:assert/strict';
import { moduleContext } from './helpers/module-vm.js';
import { createDOM } from './helpers/mini-dom.js';
import { metricKeyOf, defaultMetricKey } from '../modules/storage.js';
import { formatScore, scoreUnit } from '../modules/vs-challenge.js';
import { renderChoicePills, rememberControlFocus } from '../modules/ui-controls.js';
import { COUNTING_METRIC_VERSION, FUN_METRIC_VERSION } from '../modules/measurement-version.js';

let passed = 0;
const check = (label, fn) => { fn(); passed++; console.log(`  ✓ ${label}`); };
const make = (id, score, extra = {}) => ({ id, mode: 'challenge', tempo: 'sprint', duration: 15000, speed: 'standard', metric: 'count', metricVersion: 2, date: '2026-12-03T20:00:00.000Z', score, ...extra });
const sessions = [
  make('partial', 9999, { completed: false, elapsedDuration: 5000 }),
  make('old', 200, { metricVersion: 1 }), make('zero', 0), make('yesterday', 20, { date: '2026-12-03T09:59:00.000Z' }),
  make('peak1', 3.7, { tempo: 'cadence', duration: 30000, metric: 'peak' }), make('peak2', 3.8, { tempo: 'cadence', duration: 30000, metric: 'peak' }),
  make('fun1', 200, { mode: 'fun', metric: 'fun', duration: 30000, boostMultiplier: 1, metricVersion: 1 }),
  make('fun2', 500, { mode: 'fun', metric: 'fun', duration: 30000, boostMultiplier: 2, metricVersion: 1 }),
  make('fun-old', 800, { mode: 'fun', metric: 'fun', duration: 30000, metricVersion: 1 }),
  make('fun-v2', 300, { mode: 'fun', metric: 'fun', duration: 30000, boostMultiplier: 2, metricVersion: FUN_METRIC_VERSION })
];
const progress = { totalDuration: 9990000, totalSessions: 220, achievements: [], bestStreak: 0, xp: 0 };
const stats = moduleContext(new URL('../modules/stats.js', import.meta.url), {
  getHistorySync: () => sessions, getProgress: () => progress, mergeProgress: () => {}, sessionXP: () => 50,
  metricKeyOf, defaultMetricKey, getRecord: () => 0, scoreUnit
}, ['metricChoices', 'progression', '__setNow', 'totalTime', 'nextTahitiDayDelay', 'achievements', 'exportCSV']);
stats.__setNow('2026-12-03T20:00:00.000Z');
const choices = stats.metricChoices();
const count = choices.find((item) => item.version === 2 && item.metric === 'count');
const peak = choices.find((item) => item.metric === 'peak');
check('séries distinctes par unité, version et boost connu/inconnu', () => {
  assert.equal(choices.length, 7);
  assert.equal(new Set(choices.map((item) => item.id)).size, 7);
  assert.match(count.label, /Sprint.*15 s.*fa’arapu.*v2/);
  assert.match(peak.label, /Cadence max.*tours\/s.*v2/);
  assert.ok(choices.some((item) => item.label.includes('boost non enregistré')));
});
const series = stats.progression(7, count.key, 2);
check('score zéro inclus et jours sans session distincts', () => {
  assert.equal(series.at(-1).score, 0); assert.equal(series.at(-1).sessions, 1);
  assert.equal(series.at(-2).score, 20); assert.equal(series.at(-2).sessions, 1);
  assert.equal(series[0].score, null); assert.equal(series[0].sessions, 0);
});
check('versions anciennes et tentatives écourtées exclues ; décimales conservées', () => {
  assert.equal(series.at(-1).score, 0); // pas la moyenne avec l'ancien 200
  assert.equal(stats.progression(7, peak.key, 2).at(-1).score, 3.75);
});
check('multiplicateurs Fun non mélangés', () => {
  const fun = choices.find((item) => item.boostMultiplier === 2 && item.version === 1);
  assert.equal(stats.progression(7, fun.key, 1, 2).at(-1).score, 500);
  assert.equal(stats.progression(7, fun.key, 1, null).at(-1).score, 800);
  const currentFun = choices.find((item) => item.boostMultiplier === 2 && item.version === FUN_METRIC_VERSION);
  assert.equal(stats.progression(7, currentFun.key, FUN_METRIC_VERSION, 2).at(-1).score, 300);
});
check('temps cumulé utilise la progression conservée au-delà de 200 sessions', () => assert.equal(stats.totalTime(), 9990000));
check('jour Tahiti : délai exact de part et d’autre de minuit', () => {
  assert.equal(stats.nextTahitiDayDelay('2026-12-04T09:59:58.000Z'), 2050);
  assert.equal(stats.nextTahitiDayDelay('2026-12-04T10:00:00.000Z'), 86400050);
});
check('CSV expose unité et version ; succès verrouillés identifiables', () => {
  const csv = stats.exportCSV();
  assert.match(csv, /metrique,unite,version_mesure/); assert.match(csv, /peak,tours\/s \(max\),2/);
  assert.ok(stats.achievements().locked.every((item) => item.label && item.desc));
});

const { document, add } = createDOM(); globalThis.document = document;
const select = add('stats-metric', 'select'); const summary = add('stats-chart-summary', 'p');
const table = add('stats-data-table', 'table'); add('', 'caption', table); const tbody = add('', 'tbody', table);
const chart = add('stats-chart'); chart.clientWidth = 320;
const canvas = add('stats-canvas', 'canvas', chart); let arcs = 0;
const ctx = new Proxy({}, { get: (target, key) => key === 'arc' ? () => arcs++ : target[key] ?? (() => {}), set: (target, key, value) => { target[key] = value; return true; } });
canvas.getContext = () => ctx;
const range = add('stats-range'); add('stats-achievements'); add('stats-ach-pct'); const detail = add('stats-ach-detail');
const overview = add('stats-overview'); const screen = add('screen-stats'); const emptyState = add('stats-empty');
const headline = add('stats-progress-title'); const progressSummary = add('stats-progress-summary');
const views = moduleContext(new URL('../modules/views.js', import.meta.url), {
  document, window: { devicePixelRatio: 1, addEventListener() {} },
  getComputedStyle: () => ({ paddingLeft: '0', paddingRight: '0', getPropertyValue: () => '' }),
  metricChoices: stats.metricChoices, progression: stats.progression, achievements: stats.achievements,
  formatScore, renderChoicePills, rememberControlFocus, router: { current: 'stats' }, getHistory: () => sessions,
  getProgress: () => progress, COUNTING_METRIC_VERSION, FUN_METRIC_VERSION,
  records: () => ({ challenge: 20, rythme: 0, fun: 0 }), streak: () => 1,
  totalTime: stats.totalTime, avgPerMode: () => ({ challenge: 10 }),
  masteryLevel: () => ({ level: { icon: '🌱', label: 'Découverte' }, progress: 10 })
}, ['renderOverview', 'renderChart', 'renderRange', 'renderAchievements', 'initViews', 'selectMetric: (id) => { currentMetricId = id; }']);
check('table et résumé présentent les mêmes valeurs que le graphique', () => {
  views.selectMetric(count.id); views.renderChart();
  assert.equal(tbody.children.length, 7);
  assert.equal(tbody.children.at(-1).children[1].textContent, '0 fa’arapu');
  assert.equal(tbody.children[0].children[1].textContent, 'Aucune session');
  assert.match(summary.textContent, /2 sessions.*20 fa’arapu.*0 fa’arapu/);
  assert.equal(arcs, 2); // le point nul est dessiné ; les cinq jours absents ne le sont pas
  assert.match(canvas.getAttribute('aria-label'), /mesure v2/);
});
check('table conserve la moyenne décimale de cadence', () => {
  views.selectMetric(peak.id); views.renderChart();
  assert.equal(tbody.children.at(-1).children[1].textContent, '3,75 tours/s (max)');
});
check('changement de période conserve conditions et focus', () => {
  views.renderRange(); range.children[1].focus(); range.children[1].click();
  assert.equal(document.activeElement, range.children[1]);
  assert.equal(tbody.children.length, 30);
  assert.equal(select.children.find((option) => option.selected).value, peak.id);
});
check('succès activables : statut et condition accessibles sans survol', () => {
  views.renderAchievements();
  const button = document.querySelector('#stats-achievements button');
  assert.match(button.getAttribute('aria-label'), /Acquis|À débloquer/);
  button.click(); assert.equal(button.getAttribute('aria-expanded'), 'true');
  assert.ok(detail.textContent.length > 30); assert.equal(detail.hidden, false);
});
check('profil avec détails : temps cumulé et progression restent visibles', () => {
  views.renderOverview();
  assert.equal(screen.classList.contains('stats-is-empty'), false);
  assert.equal(emptyState.classList.contains('hidden'), true);
  assert.match(overview.innerHTML, /Temps dansé cumulé[\s\S]*166min 30s/);
  assert.match(overview.innerHTML, /Record Fun · 30 s · v2/);
});
check('suppression individuelle des derniers détails conserve les cartes et le minimum connu', () => {
  sessions.length = 0;
  progress.durationIncomplete = true;
  views.renderOverview(); views.renderChart();
  assert.equal(screen.classList.contains('stats-is-empty'), false);
  assert.equal(emptyState.classList.contains('hidden'), true);
  assert.equal(headline.textContent, 'Tes repères sont conservés');
  assert.match(progressSummary.textContent, /Au moins 166min 30s.*Aucun détail de session/);
  assert.match(overview.innerHTML, /Temps connu \(minimum\)[\s\S]*166min 30s/);
  assert.match(overview.innerHTML, /20 <span class="stats-card-unit">fa’arapu/);
  assert.match(overview.innerHTML, /Détails indisponibles/);
  assert.match(summary.textContent, /Aucun détail de session terminée conservé/);
  assert.equal(select.disabled, true);
});
check('Vider l’historique : détails et agrégats remis à zéro rétablissent le vrai état vide', () => {
  Object.assign(progress, { totalDuration: 0, totalSessions: 0, xp: 0, bestStreak: 0, records: {}, achievements: [], durationIncomplete: false });
  views.renderOverview();
  assert.equal(screen.classList.contains('stats-is-empty'), true);
  assert.equal(emptyState.classList.contains('hidden'), false);
  assert.equal(headline.textContent, 'Ta progression commence ici');
  assert.equal(overview.innerHTML, '');
});
console.log(`\nRÉSULTAT : ${passed} OK, 0 FAIL`);
