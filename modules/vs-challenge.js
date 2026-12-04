/* Défis amicaux : contrat versionné, validation et comparaison à règles égales.
   Le score est déclaré par l'expéditeur ; ce lien n'est pas une certification. */
import { COUNTING_METRIC_VERSION, FUN_METRIC_VERSION } from './measurement-version.js';

export const CHALLENGE_LINK_VERSION = 1;
const DURATIONS = [15000, 30000, 60000];
const TEMPOS = ['sprint', 'endurance', 'cadence'];
const SPEEDS = ['standard', 'rapide', 'turbo'];
const BOOSTS = [1, 1.25, 1.5, 2];
const MODES = { challenge: 'Défi Fa’arapu', rythme: 'Rythmé', fun: 'Fun' };
const TEMPO_LABELS = { sprint: 'Sprint', endurance: 'Endurance', cadence: 'Cadence max' };
const SPEED_LABELS = { standard: 'Standard', rapide: 'Rapide', turbo: 'Très rapide' };
let activeChallenge = null;

export function metricVersionForMode(mode) {
  return mode === 'fun' ? FUN_METRIC_VERSION : COUNTING_METRIC_VERSION;
}

export function scoreUnit(metric) {
  return metric === 'peak' ? 'tours/s (max)' : metric === 'fun' ? 'points Fun' : 'fa’arapu';
}

export function formatScore(score, metric, precision = metric === 'peak' ? 2 : 0) {
  return Number(score).toLocaleString('fr-FR', { maximumFractionDigits: precision });
}

function normalizeRules(value) {
  const mode = value.mode;
  const duration = Number(value.duration);
  const metricVersion = Number(value.metricVersion ?? 1);
  if (!Object.hasOwn(MODES, mode) || !DURATIONS.includes(duration) || !Number.isInteger(metricVersion) || metricVersion < 1 || metricVersion > 100) return null;
  const tempo = value.tempo || (mode === 'challenge' ? 'sprint' : mode);
  const speed = value.speed || (mode === 'fun' ? 'none' : 'standard');
  const metric = value.metric || (mode === 'fun' ? 'fun' : tempo === 'cadence' ? 'peak' : 'count');
  if (mode === 'challenge' && (!TEMPOS.includes(tempo) || !SPEEDS.includes(speed) || metric !== (tempo === 'cadence' ? 'peak' : 'count'))) return null;
  if (mode === 'rythme' && (tempo !== 'rythme' || speed !== 'standard' || metric !== 'count')) return null;
  const boostMultiplier = Number(value.boostMultiplier ?? 1);
  if (mode === 'fun' && (tempo !== 'fun' || speed !== 'none' || metric !== 'fun' || !BOOSTS.includes(boostMultiplier))) return null;
  return { mode, duration, tempo, speed, metric, metricVersion, ...(mode === 'fun' ? { boostMultiplier } : {}) };
}

export function challengeFromResult(result, name = '') {
  const rules = normalizeRules(result);
  const target = Number(result.score);
  if (result.completed === false) return null;
  if (!rules || !Number.isFinite(target) || target < 0 || target > 10000000
    || (rules.metric !== 'peak' && !Number.isInteger(target))
    || (rules.metric === 'peak' && Math.abs(target * 10 - Math.round(target * 10)) > 1e-7)) return null;
  const safeName = Array.from(String(name).replace(/[\u0000-\u001f\u007f]/g, '').trim()).slice(0, 24).join('') || 'Un ami';
  return { schemaVersion: CHALLENGE_LINK_VERSION, ...rules, target, name: safeName };
}

export function buildChallengeUrl(base, challenge) {
  const valid = challengeFromResult({ ...challenge, score: challenge.target }, challenge.name);
  if (!valid) return null;
  const url = new URL(base);
  url.search = '';
  url.hash = '';
  const params = {
    cv: CHALLENGE_LINK_VERSION, vs: valid.target, name: valid.name, mode: valid.mode,
    dur: valid.duration / 1000, tempo: valid.tempo, speed: valid.speed,
    metric: valid.metric, mv: valid.metricVersion
  };
  if (valid.mode === 'fun') params.boost = valid.boostMultiplier;
  Object.entries(params).forEach(([key, value]) => url.searchParams.set(key, String(value)));
  return url.href;
}

export function parseChallengeUrl(search) {
  const params = new URLSearchParams(search);
  if (!params.has('vs')) return { status: 'none' };
  if (!params.has('cv')) return { status: 'legacy', message: 'Ce lien ancien ne contient pas toutes les règles. Demande un nouveau défi pour comparer les scores.' };
  const required = ['cv', 'vs', 'mode', 'dur', 'tempo', 'speed', 'metric', 'mv'];
  if (required.some((key) => params.getAll(key).length !== 1 || !params.get(key)?.trim()) || Number(params.get('cv')) !== CHALLENGE_LINK_VERSION) {
    return { status: 'invalid', message: 'Ce lien de défi est incomplet ou utilise un format non pris en charge.' };
  }
  const challenge = challengeFromResult({
    mode: params.get('mode'), duration: Number(params.get('dur')) * 1000,
    tempo: params.get('tempo'), speed: params.get('speed'), metric: params.get('metric'),
    metricVersion: Number(params.get('mv')), score: Number(params.get('vs')),
    boostMultiplier: Number(params.get('boost') ?? 1)
  }, params.get('name') || 'Un ami');
  if (!challenge || (challenge.mode === 'fun' && params.getAll('boost').length !== 1)) {
    return { status: 'invalid', message: 'Les règles ou le score de ce défi ne sont pas valides.' };
  }
  if (challenge.metricVersion !== metricVersionForMode(challenge.mode)) {
    return { status: 'incompatible', challenge, message: 'Ce défi utilise une autre version de mesure. Demande un nouveau lien pour comparer les mêmes règles.' };
  }
  return { status: 'ready', challenge };
}

export function describeChallenge(challenge) {
  const config = [MODES[challenge.mode], challenge.mode === 'challenge' ? TEMPO_LABELS[challenge.tempo] : '',
    `${challenge.duration / 1000} s`, challenge.mode === 'challenge' ? SPEED_LABELS[challenge.speed] : '',
    challenge.mode === 'fun' ? `boost ×${challenge.boostMultiplier}` : '', `mesure v${challenge.metricVersion}`].filter(Boolean).join(' · ');
  return `${formatScore(challenge.target, challenge.metric)} ${scoreUnit(challenge.metric)} — ${config}`;
}

export function setActiveChallenge(challenge) {
  activeChallenge = challenge ? challengeFromResult({ ...challenge, score: challenge.target }, challenge.name) : null;
  return getActiveChallenge();
}
export function getActiveChallenge() { return activeChallenge ? { ...activeChallenge } : null; }
export function clearActiveChallenge() { activeChallenge = null; }

export function compareChallenge(challenge, result) {
  if (!challenge) return null;
  if (result.completed === false) return { status: 'incomplete', message: 'Tentative écourtée : termine la durée prévue pour comparer ce défi.' };
  const rules = normalizeRules(result);
  const fields = ['mode', 'tempo', 'speed', 'duration', 'metric', 'metricVersion'];
  if (challenge.mode === 'fun') fields.push('boostMultiplier');
  if (!rules || fields.some((key) => challenge[key] !== rules[key]) || !Number.isFinite(result.score)) {
    return { status: 'incomparable', message: 'Comparaison indisponible : les règles ou la version de mesure ont changé.' };
  }
  const delta = result.score - challenge.target;
  const status = Math.abs(delta) < 1e-9 ? 'tie' : delta > 0 ? 'won' : 'lost';
  const title = { won: 'Défi relevé !', tie: 'Égalité !', lost: 'Objectif à retenter' }[status];
  return { status, delta, message: `${title} ${formatScore(result.score, result.metric)} contre ${formatScore(challenge.target, challenge.metric)} ${scoreUnit(challenge.metric)} pour ${challenge.name}.` };
}

export function renderChallengeConfig(mode, onCancel) {
  const prefix = mode === 'challenge' ? 'config' : mode;
  const panel = document.getElementById(`${prefix}-vs`);
  const current = activeChallenge?.mode === mode ? activeChallenge : null;
  if (panel) {
    panel.hidden = !current;
    panel.replaceChildren();
    if (current) {
      const text = document.createElement('p');
      text.textContent = `Défi de ${current.name} : ${describeChallenge(current)}. Règles conservées pour cette tentative.`;
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'btn-secondary';
      button.textContent = 'Quitter ce défi et choisir mes réglages';
      button.addEventListener('click', () => { clearActiveChallenge(); onCancel(); });
      panel.append(text, button);
    }
  }
  const fields = mode === 'challenge' ? ['tempo', 'duration', 'speed'] : ['duration'];
  fields.forEach((field) => document.querySelectorAll(`#${prefix}-${field} button`).forEach((button) => { button.disabled = Boolean(current); }));
}

export function formatSessionDuration(result) {
  const planned = Math.round((Number(result.duration) || 0) / 1000);
  if (result.completed === false) {
    const active = Math.min(Number(result.duration) || 0, Math.max(0, Number(result.elapsedDuration) || 0)) / 1000;
    return `${active.toLocaleString('fr-FR', { maximumFractionDigits: 1 })} s actives sur ${planned} s prévues — session écourtée`;
  }
  return `${planned} s`;
}

export function renderChallengeOutcome(result) {
  const shareButton = document.getElementById('share-vs');
  if (shareButton) shareButton.disabled = result.completed === false;
  const availability = document.getElementById('result-vs-availability');
  if (availability) availability.hidden = result.completed !== false;
  const panel = document.getElementById('result-vs');
  if (!panel) return;
  const comparison = compareChallenge(activeChallenge, result);
  panel.hidden = !comparison;
  panel.textContent = comparison ? `${comparison.message} Défi amical, score déclaré par l’expéditeur.` : '';
}
