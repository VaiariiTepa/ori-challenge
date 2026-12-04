import assert from 'node:assert/strict';
import {
  challengeFromResult, buildChallengeUrl, parseChallengeUrl, describeChallenge,
  compareChallenge, setActiveChallenge, clearActiveChallenge, getActiveChallenge,
  renderChallengeConfig, renderChallengeOutcome, formatSessionDuration
} from '../modules/vs-challenge.js';
import { COUNTING_METRIC_VERSION, FUN_METRIC_VERSION } from '../modules/measurement-version.js';
import { createDOM } from './helpers/mini-dom.js';

let passed = 0;
const check = (label, fn) => { fn(); passed++; console.log(`  ✓ ${label}`); };

for (const duration of [15000, 30000, 60000]) {
  for (const tempo of ['sprint', 'endurance', 'cadence']) {
    for (const speed of ['standard', 'rapide', 'turbo']) {
      check(`aller-retour ${tempo} ${duration} ${speed}`, () => {
        const metric = tempo === 'cadence' ? 'peak' : 'count';
        const original = challengeFromResult({ mode: 'challenge', tempo, speed, metric, metricVersion: COUNTING_METRIC_VERSION, duration, score: metric === 'peak' ? 3.7 : 120 }, 'Alice & Bob');
        const url = buildChallengeUrl('https://example.test/ori/?ancien=1#ancre', original);
        const parsed = parseChallengeUrl(new URL(url).search);
        assert.equal(parsed.status, 'ready');
        assert.deepEqual(parsed.challenge, original);
        assert.equal(new URL(url).pathname, '/ori/');
        assert.equal(new URL(url).hash, '');
      });
    }
  }
  check(`Rythmé ${duration}`, () => {
    const original = challengeFromResult({ mode: 'rythme', duration, metricVersion: COUNTING_METRIC_VERSION, score: 42 }, 'A');
    assert.deepEqual(parseChallengeUrl(new URL(buildChallengeUrl('https://example.test/', original)).search).challenge, original);
  });
  for (const boostMultiplier of [1, 1.25, 1.5, 2]) {
    check(`Fun ${duration} boost ${boostMultiplier}`, () => {
      const original = challengeFromResult({ mode: 'fun', duration, metricVersion: FUN_METRIC_VERSION, boostMultiplier, score: 450 }, 'A');
      const parsed = parseChallengeUrl(new URL(buildChallengeUrl('https://example.test/', original)).search);
      assert.equal(parsed.status, 'ready');
      assert.deepEqual(parsed.challenge, original);
      assert.match(describeChallenge(original), /450 points Fun/);
    });
  }
}

const target = challengeFromResult({ mode: 'challenge', tempo: 'cadence', speed: 'turbo', metric: 'peak', metricVersion: COUNTING_METRIC_VERSION, duration: 30000, score: 3.7 }, '<Alice>');
const search = new URL(buildChallengeUrl('https://example.test/', target)).search;
check('décimale et unité de cadence conservées', () => assert.match(describeChallenge(target), /3,7 tours\/s \(max\)/));
check('ancien lien explicitement non comparable', () => assert.equal(parseChallengeUrl('?vs=120&mode=challenge&dur=60').status, 'legacy'));
check('version de mesure ancienne refusée', () => assert.equal(parseChallengeUrl(search.replace('mv=2', 'mv=1')).status, 'incompatible'));
for (const [key, value] of [['mode', 'inconnu'], ['dur', '45'], ['tempo', 'endurance'], ['speed', 'evil'], ['vs', 'Infinity'], ['vs', '-1'], ['vs', '3.75'], ['mv', '0'], ['cv', '9']]) {
  check(`entrée invalide ${key}=${value}`, () => {
    const params = new URLSearchParams(search); params.set(key, value);
    assert.equal(parseChallengeUrl(params.toString()).status, 'invalid');
  });
}
check('paramètres dupliqués refusés', () => assert.equal(parseChallengeUrl(search + '&dur=60').status, 'invalid'));
check('paramètre indispensable manquant refusé', () => { const params = new URLSearchParams(search); params.delete('speed'); assert.equal(parseChallengeUrl(params.toString()).status, 'invalid'); });
for (const [score, status] of [[4, 'won'], [3.7, 'tie'], [3.6, 'lost']]) {
  check(`résultat ${status}`, () => assert.equal(compareChallenge(target, { ...target, score }).status, status));
}
for (const patch of [{ duration: 60000 }, { metricVersion: 1 }, { speed: 'standard' }, { metric: 'count' }]) {
  check(`règles changées : ${JSON.stringify(patch)}`, () => assert.equal(compareChallenge(target, { ...target, score: 8, ...patch }).status, 'incomparable'));
}
check('Fun avec boost différent non comparable', () => {
  const fun = challengeFromResult({ mode: 'fun', duration: 30000, metricVersion: FUN_METRIC_VERSION, score: 450, boostMultiplier: 2 }, 'A');
  assert.equal(compareChallenge(fun, { ...fun, score: 500, boostMultiplier: 1 }).status, 'incomparable');
});
check('Fun v1 reste lisible mais son défi est incompatible avec le moteur v2', () => {
  const legacy = challengeFromResult({ mode: 'fun', duration: 30000, score: 450, boostMultiplier: 2 }, 'A');
  assert.equal(legacy.metricVersion, 1);
  const parsed = parseChallengeUrl(new URL(buildChallengeUrl('https://example.test/', legacy)).search);
  assert.equal(parsed.status, 'incompatible');
  assert.equal(parsed.challenge.target, 450);
  assert.equal(compareChallenge(legacy, { ...legacy, metricVersion: FUN_METRIC_VERSION, score: 500 }).status, 'incomparable');
});

const { document, add } = createDOM(); globalThis.document = document;
const panel = add('config-vs'); const outcome = add('result-vs');
const shareButton = add('share-vs', 'button'); const availability = add('result-vs-availability');
for (const field of ['tempo', 'duration', 'speed']) add('', 'button', add(`config-${field}`));
check('configuration du défi verrouillée et résultat explicite', () => {
  setActiveChallenge(target); renderChallengeConfig('challenge', () => renderChallengeConfig('challenge', () => {}));
  assert.equal(panel.hidden, false);
  assert.ok(document.querySelectorAll('#config-duration button').every((button) => button.disabled));
  renderChallengeOutcome({ ...target, score: 4 });
  assert.match(outcome.textContent, /Défi relevé/);
  assert.match(outcome.textContent, /<Alice>/); // du texte, jamais injecté comme HTML
});
check('tentative écourtée : ni partage comparable ni victoire artificielle', () => {
  const partial = { ...target, score: 5, completed: false, elapsedDuration: 1500 };
  assert.equal(challengeFromResult(partial, 'A'), null);
  assert.equal(compareChallenge(target, partial).status, 'incomplete');
  renderChallengeOutcome(partial);
  assert.equal(shareButton.disabled, true); assert.equal(availability.hidden, false);
  assert.match(outcome.textContent, /Tentative écourtée/);
  assert.match(formatSessionDuration(partial), /1,5 s actives sur 30 s prévues/);
  renderChallengeOutcome({ ...target, score: 4, completed: true });
  assert.equal(shareButton.disabled, false); assert.equal(availability.hidden, true);
});
check('annuler le défi rend les réglages et masque le bilan suivant', () => {
  panel.querySelector('button').click();
  assert.equal(getActiveChallenge(), null);
  assert.ok(document.querySelectorAll('#config-duration button').every((button) => !button.disabled));
  renderChallengeOutcome({ ...target, score: 4 });
  assert.equal(outcome.hidden, true);
  clearActiveChallenge();
});

console.log(`\nRÉSULTAT : ${passed} OK, 0 FAIL`);
