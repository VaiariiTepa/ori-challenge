import assert from 'node:assert/strict';
import { moduleContext } from './helpers/module-vm.js';
import { createDOM } from './helpers/mini-dom.js';
import * as controls from '../modules/ui-controls.js';
import * as vs from '../modules/vs-challenge.js';
import { COUNTING_METRIC_VERSION, FUN_METRIC_VERSION } from '../modules/measurement-version.js';
import { MODES } from '../modules/state.js';
import { DAILY_CONFIG, dailyTarget, isDailyDone, recommendModeId } from '../modules/session-logic.js';
import { dayKeyTahiti, nextTahitiDayDelay } from '../modules/stats.js';

let passed = 0;
const check = (label, fn) => { fn(); passed++; console.log(`  ✓ ${label}`); };
const tempos = { sprint: { label: 'Sprint', dur: 15000, metric: 'count' }, endurance: { label: 'Endurance', dur: 60000, metric: 'count' }, cadence: { label: 'Cadence max', dur: 30000, metric: 'peak' } };
const speedProfiles = { standard: { label: 'Standard' }, rapide: { label: 'Rapide' }, turbo: { label: 'Très rapide' } };
const keyOf = (config) => `${config.mode}:${config.tempo || ''}:${config.duration}:${config.speed || ''}:${config.metric || ''}:v${config.metricVersion || 1}`;
{
  const { document, add } = createDOM(); globalThis.document = document;
  for (const id of ['config-record', 'config-tempo', 'config-duration', 'config-speed', 'config-magic', 'config-vs']) add(id);
  const records = new Map([
    ['challenge:sprint:15000:standard:count:v2', 20], ['challenge:sprint:60000:standard:count:v2', 90],
    ['challenge:cadence:30000:standard:peak:v2', 3.7], ['challenge:cadence:30000:turbo:peak:v2', 5.2]
  ]);
  const api = moduleContext(new URL('../modules/challenge.js', import.meta.url), {
    document, COUNTING_METRIC_VERSION, tempos, speedProfiles, ...controls, ...vs,
    getRecord: (_mode, key) => records.get(key) || 0, metricKeyOf: keyOf
  }, ['renderConfig', 'setChallengeConfig'], { before: '/* ---------- Calibration ---------- */' });
  api.renderConfig();
  check('record 15 s initial, puis 60 s immédiat et focus conservé', () => {
    assert.match(document.getElementById('config-record').textContent, /20 fa’arapu/);
    const group = document.getElementById('config-duration'); group.children[2].focus(); group.children[2].click();
    assert.match(document.getElementById('config-record').textContent, /90 fa’arapu/);
    assert.equal(document.activeElement, group.children[2]);
  });
  check('changer tempo et vitesse recalcule le record avec son unité/version', () => {
    document.getElementById('config-tempo').children[2].click();
    assert.match(document.getElementById('config-record').textContent, /3,7 tours\/s.*v2/);
    document.getElementById('config-speed').children[2].click();
    assert.match(document.getElementById('config-record').textContent, /5,2 tours\/s/);
    document.getElementById('config-duration').children[2].click();
    assert.match(document.getElementById('config-record').textContent, /Pas encore de record/);
  });
}
{
  const { document, add } = createDOM(); globalThis.document = document;
  for (const id of ['rythme-record', 'rythme-duration', 'rythme-track', 'rythme-loop', 'rythme-loop-info', 'rythme-magic', 'rythme-vs']) add(id);
  const api = moduleContext(new URL('../modules/rythme.js', import.meta.url), {
    document, COUNTING_METRIC_VERSION, ...controls, ...vs, TRACKS: { pahu: { label: 'Pahu', bpm: 90 } },
    getRecord: (_mode, key) => key.includes(':60000:') ? 99 : 33, metricKeyOf: keyOf
  }, ['renderRythmeConfig', 'setRythmeConfig'], { before: '/* ---------- Flux' });
  api.renderRythmeConfig();
  check('Rythmé : durée reçue et record actualisés sans quitter la config', () => {
    assert.match(document.getElementById('rythme-record').textContent, /33 fa’arapu.*v2/);
    document.getElementById('rythme-duration').children[2].click();
    assert.match(document.getElementById('rythme-record').textContent, /99 fa’arapu/);
    api.setRythmeConfig({ duration: 15000 }); api.renderRythmeConfig();
    assert.equal(document.getElementById('rythme-duration').children[0].getAttribute('aria-pressed'), 'true');
  });
}
{
  const { document, add } = createDOM(); globalThis.document = document;
  for (const id of ['fun-record', 'fun-duration', 'fun-vs']) add(id);
  const api = moduleContext(new URL('../modules/fun.js', import.meta.url), {
    document, FUN_METRIC_VERSION, ...controls, ...vs, KEYS: { funTotal: 'fun-total' }, get: () => 0,
    getRecord: (_mode, key) => key.endsWith(`:v${FUN_METRIC_VERSION}`) ? key.includes(':60000:') ? 400 : 100 : 9999, metricKeyOf: keyOf
  }, ['renderFunConfig', 'setFunConfig'], { before: '/* ---------- Flux' });
  check('Fun : record et durée de défi explicites', () => {
    api.setFunConfig({ duration: 60000 }); api.renderFunConfig();
    assert.match(document.getElementById('fun-record').textContent, /400 points Fun.*v2/);
    assert.equal(document.getElementById('fun-duration').children[2].getAttribute('aria-pressed'), 'true');
  });
}

function mainHarness(search = '') {
  vs.clearActiveChallenge();
  const { document, add } = createDOM(); globalThis.document = document;
  for (const id of ['home-vs-banner', 'vs-banner-title', 'vs-banner-sub', 'vs-banner-accept', 'config-mode-title', 'rythme-mode-title', 'fun-mode-title', 'mode-strip', 'daily-title', 'daily-hint', 'daily-badge', 'set-recal']) add(id, id.endsWith('accept') || id === 'set-recal' ? 'button' : 'div');
  let clock = '2026-12-03T20:00:00.000Z';
  class ClockDate extends Date { constructor(...args) { super(...(args.length ? args : [clock])); } }
  const data = []; const calls = []; const toasts = []; const timers = new Map(); let id = 0;
  const noop = () => {};
  const router = { current: 'home', show: (screen) => { router.current = screen; }, back: noop };
  const dependencies = {
    document, FUN_METRIC_VERSION, Date: ClockDate, window: { location: { search } }, ...controls, ...vs,
    state: { selectMode: (mode) => calls.push(['mode', mode]) }, MODES, router,
    getSettings: () => ({}), getRecord: () => 0, getHistory: () => data, getName: () => '', defaultMetricKey: noop, metricKeyOf: keyOf,
    setChallengeConfig: (config) => calls.push(['set', 'challenge', config]), setRythmeConfig: (config) => calls.push(['set', 'rythme', config]), setFunConfig: (config) => calls.push(['set', 'fun', config]),
    renderConfig: () => calls.push(['render', 'challenge']), renderRythmeConfig: () => calls.push(['render', 'rythme']), renderFunConfig: () => calls.push(['render', 'fun']),
    streak: () => 0, dayKeyTahiti, DAILY_CONFIG, dailyTarget, isDailyDone, recommendModeId,
    nextTahitiDayDelay: () => nextTahitiDayDelay(clock), dancerPassport: () => ({ totalXP: 0, rank: 'Premiers pas', crown: '', progressPct: 0 }),
    requestPersistentStorage: async () => false, showToast: (message) => toasts.push(message), VERSION: 'test',
    setTimeout: (fn, delay) => { timers.set(++id, { fn, delay }); return id; }, clearTimeout: (key) => timers.delete(key)
  };
  for (const name of ['initChallenge', 'initRythme', 'initFun', 'initViews', 'openStats', 'openHistory', 'initHistory', 'initSettings', 'renderSettings', 'applySettingsEffects', 'initOnboarding', 'maybeShowOnboarding', 'initPackSheet', 'openPackSheet', 'registerSW', 'listenInstallPrompt', 'unlockAudio', 'maybeEnableCameraDebug']) dependencies[name] = noop;
  const api = moduleContext(new URL('../modules/main.js', import.meta.url), dependencies, ['init', 'checkVsUrlParams']);
  return { api, document, calls, data, toasts, timers, setClock: (value) => { clock = value; } };
}

for (const mode of ['challenge', 'rythme', 'fun']) {
  check(`accepter VS ${mode} applique la durée avant le rendu`, () => {
    const challenge = vs.challengeFromResult({ mode, duration: 60000, score: mode === 'fun' ? 450 : 120, metricVersion: mode === 'fun' ? FUN_METRIC_VERSION : COUNTING_METRIC_VERSION, boostMultiplier: 2 }, 'A');
    const harness = mainHarness(new URL(vs.buildChallengeUrl('https://example.test/', challenge)).search);
    harness.api.checkVsUrlParams(); harness.document.getElementById('vs-banner-accept').click();
    assert.equal(harness.calls[0][0], 'set'); assert.equal(harness.calls[0][2].duration, 60000);
    assert.equal(harness.calls.at(-1)[0], 'render'); assert.equal(vs.getActiveChallenge().mode, mode);
  });
}
check('ancien lien présenté sans lancer une comparaison fausse', () => {
  const harness = mainHarness('?vs=120&mode=challenge&dur=60'); harness.api.checkVsUrlParams();
  assert.equal(harness.document.getElementById('vs-banner-accept').hidden, true);
  assert.match(harness.document.getElementById('vs-banner-sub').textContent, /ancien/);
});
const home = mainHarness(); home.api.init();
check('défi du jour réussi visible au premier retour accueil', () => {
  const score = dailyTarget('2026-12-03');
  home.data.push({ ...DAILY_CONFIG, score, metric: 'count', date: '2026-12-03T20:00:00.000Z' });
  home.document.dispatchEvent({ type: 'ori-route-changed', detail: { screen: 'home' } });
  assert.match(home.document.getElementById('daily-badge').textContent, /Réussi/);
});
check('effacement/import via ori-data-changed rafraîchit immédiatement', () => {
  home.data.length = 0; home.document.dispatchEvent({ type: 'ori-data-changed' });
  assert.equal(home.document.getElementById('daily-badge').textContent, 'Sprint');
});
check('retour visible après minuit Tahiti actualise le jour et sa cible', () => {
  home.setClock('2026-12-04T10:00:00.000Z');
  home.document.dispatchEvent({ type: 'visibilitychange' });
  assert.equal(home.document.getElementById('daily-title').textContent, `${dailyTarget('2026-12-04')} en 15s`);
  assert.ok([...home.timers.values()].some((timer) => timer.delay === 86400050));
});
check('Re-calibrer depuis réglages quitte la cible VS', () => {
  vs.setActiveChallenge(vs.challengeFromResult({ mode: 'challenge', duration: 15000, metricVersion: 2, score: 120 }, 'A'));
  home.document.getElementById('set-recal').click();
  assert.equal(vs.getActiveChallenge(), null);
});
check('copie IDB réussie : message de conservation pour quota ou autre erreur locale', () => {
  for (const kind of ['history-quota', 'history']) {
    home.document.dispatchEvent({ type: 'ori-storage-error', detail: { kind, saved: true } });
    assert.match(home.toasts.at(-1), /^Session conservée/);
  }
});
check('échec des deux stockages : message explicite de non sauvegarde', () => {
  for (const kind of ['history-quota', 'history']) {
    home.document.dispatchEvent({ type: 'ori-storage-error', detail: { kind, saved: false } });
    assert.match(home.toasts.at(-1), /^Session non sauvegardée/);
  }
});
console.log(`\nRÉSULTAT : ${passed} OK, 0 FAIL`);
