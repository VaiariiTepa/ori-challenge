/* ============================================================
   ORI-CHALLENGE — MAIN (orchestrateur)
   Splash → Home + navigation + rendu cards modes + défi du jour
   + branchement du mode Challenge (Feature 2).
   ============================================================ */

import { state, MODES } from './state.js';
import { FUN_METRIC_VERSION } from './measurement-version.js';
import { router } from './router.js';
import { getSettings, saveSettings, getRecord, getHistory, getName, defaultMetricKey, metricKeyOf, requestPersistentStorage } from './storage.js';
import { initChallenge, renderConfig, setChallengeConfig } from './challenge.js';
import { initRythme, renderRythmeConfig, setRythmeConfig } from './rythme.js';
import { initFun, renderFunConfig, setFunConfig } from './fun.js';
import { initViews, openStats, openHistory } from './views.js';
import { initHistory } from './history.js';
import { initSettings, renderSettings, applySettingsEffects, VERSION } from './settings.js';
import { initOnboarding, maybeShowOnboarding } from './onboarding.js';
import { initPackSheet, openPackSheet } from './packs.js';
import { showToast } from './toast.js';
import { registerSW, listenInstallPrompt } from './pwa.js';
import { streak, dayKeyTahiti, dancerPassport, nextTahitiDayDelay } from './stats.js';
import { unlockAudio } from './audio.js';
import { maybeEnableCameraDebug } from './camera-debug.js';
import { DAILY_CONFIG, dailyTarget, isDailyDone, recommendModeId } from './session-logic.js';

import { triggerHaptic } from './haptics.js';
import { initRadioKeyboard, syncRadioGroups, rememberControlFocus } from './ui-controls.js';
import { parseChallengeUrl, describeChallenge, setActiveChallenge, clearActiveChallenge } from './vs-challenge.js';

const SPLASH_MS = 800; // P2.F : splash court — le préchauffage du modèle tourne en idle
/* ---------- Rendu Home ---------- */

function renderPassport() {
  const p = dancerPassport();
  const name = getName() || 'Danseur';
  const nameEl = document.getElementById('passport-name');
  const crownEl = document.getElementById('passport-crown');
  const rankEl = document.getElementById('passport-rank');
  const xpEl = document.getElementById('passport-xp');
  const fillEl = document.getElementById('passport-bar-fill');

  if (nameEl) nameEl.textContent = name;
  if (crownEl) crownEl.textContent = p.crown;
  if (rankEl) rankEl.textContent = p.rank;
  if (xpEl) xpEl.textContent = `${p.totalXP} XP`;
  if (fillEl) fillEl.style.width = `${p.progressPct}%`;
}

// Une invitation reçue est présentée une seule fois. Les anciens liens restent
// lisibles comme invitations, sans inventer les règles nécessaires au duel.
let _vsChecked = false;
function checkVsUrlParams() {
  if (_vsChecked) return;
  _vsChecked = true;
  const parsed = parseChallengeUrl(window.location.search);
  if (parsed.status === 'none') return;
  const banner = document.getElementById('home-vs-banner');
  const title = document.getElementById('vs-banner-title');
  const sub = document.getElementById('vs-banner-sub');
  const btn = document.getElementById('vs-banner-accept');
  if (!banner || !title || !sub || !btn) return;
  banner.classList.remove('hidden');
  const ready = parsed.status === 'ready';
  title.textContent = parsed.challenge ? `Défi de ${parsed.challenge.name}` : 'Défi reçu';
  sub.textContent = ready
    ? `${describeChallenge(parsed.challenge)}. Défi amical, score déclaré par l’expéditeur.`
    : parsed.message;
  btn.disabled = !ready;
  btn.hidden = !ready;
  if (ready) btn.onclick = () => {
    banner.classList.add('hidden');
    onSelectMode(parsed.challenge.mode, parsed.challenge);
    showToast('Défi prêt : mêmes règles et même unité pour cette tentative.');
  };
}

function renderStreak() {
  const str = streak();
  const countEl = document.getElementById('home-streak-count');
  const pillEl = document.getElementById('home-streak-pill');
  if (!countEl || !pillEl) return;
  countEl.textContent = `${str} j`;
  pillEl.classList.toggle('has-streak', str > 0);
  pillEl.setAttribute('aria-label', str > 0 ? `Série active : ${str} jour${str > 1 ? 's' : ''} consécutifs` : 'Aucune série active');
}

function renderHome() {
  renderStreak();
  renderPassport();
  renderDaily();
  checkVsUrlParams();
  const strip = document.getElementById('mode-strip');
  if (!strip) return;
  const restoreFocus = rememberControlFocus(strip);
  strip.innerHTML = '';

  for (const id of Object.keys(MODES)) {
    const m = MODES[id];
    // §9.1 : le record affiché sur la carte est celui de la clé par défaut du
    // mode (config de référence) — jamais le max de métriques incompatibles.
    const record = getRecord(id, defaultMetricKey(id));

    const card = document.createElement('button');
    card.className = 'mode-card';
    card.dataset.mode = id;
    card.dataset.value = id;
    card.setAttribute('aria-label', m.name);
    card.innerHTML = `
      <div class="mode-card-top">
        <span class="mode-card-emoji">${m.emoji}</span>
        <span class="mode-card-chevron" aria-hidden="true">›</span>
      </div>
      <div class="mode-card-body">
        <span class="mode-card-title">${m.name}</span>
        <span class="mode-card-sub">${m.tagline}</span>
      </div>
      ${record > 0 ? `<span class="mode-card-record">Record ${record}${id === 'fun' ? ` · v${FUN_METRIC_VERSION}` : ''}</span>` : ''}
    `;
    card.addEventListener('click', () => onSelectMode(m.id));
    strip.appendChild(card);
  }
  restoreFocus();
}

/* MOD-07 : objectif déterministe calé sur le MÊME jour que la validation
   (jour Tahiti, dayKeyTahiti) — avant, la cible changeait à minuit UTC
   (14 h à Tahiti) alors que la réussite était comptée par jour Tahiti. */
function renderDaily(date = new Date()) {
  const title = document.getElementById('daily-title');
  const hint = document.getElementById('daily-hint');
  const badge = document.getElementById('daily-badge');
  if (!title || !hint) return;

  const todayKey = dayKeyTahiti(date);
  const n = dailyTarget(todayKey); // 20-60, stable par jour Tahiti
  title.textContent = `${n} en 15s`;

  // Réussi seulement par un Challenge Sprint 15 s du jour (jamais des points Fun).
  const isDoneToday = isDailyDone(getHistory(), { todayKey, target: n, dayKeyOf: dayKeyTahiti });

  if (isDoneToday) {
    if (badge) {
      badge.textContent = '✓ Réussi !';
      badge.classList.add('daily-done');
    }
    hint.textContent = 'Défi accompli ! Reviens demain pour le prochain 🌺';
  } else {
    if (badge) {
      badge.textContent = 'Sprint';
      badge.classList.remove('daily-done');
    }
    hint.textContent = 'Ta dose d’ori du jour 🌺';
  }
}

/* ---------- Mode "Pour toi" (DE-08) ---------- */

/* MOD-18 : plus de comparaison d'unités hétérogènes (points Fun vs tours) —
   chaque session est rapportée au record de SA métrique (session-logic). */
function recommendedMode() {
  return MODES[recommendModeId(getHistory(), metricKeyOf)] || MODES.challenge;
}

let _forYouBound = false;
function renderRecommended() {
  const el = document.getElementById('for-you');
  if (!el) return;
  const m = recommendedMode();
  el.innerHTML = `
    <span class="for-you-icon">${m.emoji}</span>
    <span class="for-you-body">
      <span class="for-you-label">Pour toi</span>
      <span class="for-you-name">${m.name}</span>
    </span>
    <span class="mode-card-chevron" aria-hidden="true">›</span>
  `;
  el.classList.remove('hidden');
  // Attachement unique : renderRecommended est re-appelé à chaque retour sur
  // home (ori-route-changed). Sans ce garde, on empile un listener par
  // passage → un tap déclenche N navigations et pollue la pile du router.
  if (!_forYouBound) {
    _forYouBound = true;
    // La carte est recalculée après chaque retour à l'accueil. Résoudre la
    // recommandation au clic évite de conserver le mode du premier rendu.
    el.addEventListener('click', () => onSelectMode(recommendedMode().id));
  }
}

/* ---------- Navigation / actions ---------- */

function onSelectMode(modeId, challenge = null) {
  setActiveChallenge(challenge);
  if (challenge) {
    if (modeId === 'challenge') setChallengeConfig(challenge);
    else if (modeId === 'rythme') setRythmeConfig(challenge);
    else if (modeId === 'fun') setFunConfig(challenge);
  }
  state.selectMode(modeId);
  if (modeId === 'challenge') {
    document.getElementById('config-mode-title').textContent = MODES.challenge.name;
    renderConfig();
    router.show('config', { transition: 'forward' });
  } else if (modeId === 'rythme') {
    document.getElementById('rythme-mode-title').textContent = MODES.rythme.name;
    renderRythmeConfig();
    router.show('rythme-config', { transition: 'forward' });
  } else {
    document.getElementById('fun-mode-title').textContent = MODES.fun.name;
    renderFunConfig();
    router.show('fun-config', { transition: 'forward' });
  }
}

function bindActions() {
  document.getElementById('set-recal')?.addEventListener('click', clearActiveChallenge);
  document.querySelectorAll('[data-action]').forEach((el) => {
    el.addEventListener('click', () => {
      const a = el.dataset.action;
      switch (a) {
        case 'settings': {
          renderSettings();
          syncRadioGroups();
          const btn = document.querySelector('[data-action="settings"]');
          let origin = null;
          if (btn) {
            const rect = btn.getBoundingClientRect();
            origin = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
          }
          router.show('settings', { transition: 'morph', origin });
          break;
        }
        case 'daily':
          // Défi du jour lançable — MOD-07 : la config Sprint 15 s est imposée
          // (cohérente avec « N en 15s » et avec la validation du défi), même si
          // l'utilisateur avait choisi un autre tempo/une autre durée avant.
          renderDaily();
          setChallengeConfig({ tempo: DAILY_CONFIG.tempo, duration: DAILY_CONFIG.duration });
          onSelectMode(DAILY_CONFIG.mode);
          break;
        case 'start':
          onSelectMode('challenge');
          break;
        case 'nav-stats': {
          const rect = el.getBoundingClientRect();
          const origin = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
          openStats(origin);
          break;
        }
        case 'nav-history': {
          const rect = el.getBoundingClientRect();
          const origin = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
          openHistory(origin);
          break;
        }
        case 'nav-dance':
          // Destination « Danser » : retour à l'accueil.
          goToHome();
          break;
        case 'nav-magic':
          // Ouvre le sélecteur de pack d'effets (Mode Magique).
          openPackSheet();
          break;
        case 'nav-back':
          router.back();
          break;
        default:
          break;
      }
    });
  });
}

/* ---------- Démarrage ---------- */

function goToHome() {
  router.show('home', { transition: 'forward' });
}

/* ---------- Ahi Flow : direction par défaut des nouveaux profils ---------- */

/** Vrai si le profil n'a encore aucune donnée ni réglage enregistré. */
function isFreshProfile() {
  try {
    return !localStorage.getItem('ori-settings')
      && !localStorage.getItem('faarapu-history')
      && !localStorage.getItem('faarapu-calibration')
      && !localStorage.getItem('ori-name');
  } catch { return false; }
}

/** Nouveaux profils uniquement : Ahi Flow devient la palette explicite.
    Les profils existants conservent la leur (aucune préférence écrasée). */
function applyAhiFlowDefaults() {
  if (!isFreshProfile()) return;
  const next = saveSettings({ palette: 'ahi' });
  document.documentElement.dataset.palette = 'ahi';
  applySettingsEffects(next);
}

/** Le passeport (XP, niveau) vit dans Progression : l'accueil garde l'action
    dominante. Les identifiants sont conservés, seul le conteneur change. */
function relocatePassport() {
  const passport = document.getElementById('home-passport');
  const note = document.querySelector('#screen-home .home-practice-note');
  const host = document.querySelector('#screen-stats .stats-scroll');
  if (!host) return;
  if (passport) host.insertBefore(passport, host.firstChild);
  if (note) host.insertBefore(note, passport ? passport.nextSibling : host.firstChild);
}

function init() {
  const s = getSettings();
  document.documentElement.dataset.theme = s.darkMode === false ? 'light' : 'dark';
  applySettingsEffects(s);
  applyAhiFlowDefaults();
  relocatePassport();

  // Déverrouille l'AudioContext au premier geste utilisateur (impératif iOS) :
  // le premier appel audio arrive après le countdown (hors geste), sans unlock
  // la session démarre muette et playTrack se tait sans garde-fou.
  unlockAudio();

  // P4 : demande le stockage persistant (les vidéos IndexedDB ne doivent pas
  // être évincées sous pression de quota). Silencieux si refusé/non supporté.
  void requestPersistentStorage();

  renderHome();
  renderRecommended();
  bindActions();
  initChallenge();
  initRythme();
  initFun();
  initViews();
  initHistory();
  initSettings();
  initPackSheet();
  initOnboarding();
  initRadioKeyboard();

  // Haptique de pression (2026-08-16) : 8ms au toucher de tout élément
  // interactif, synchronisée avec l'état pressé CSS (règle NN/g < 100ms).
  // Respecte le toggle « Retour haptique » des Réglages. Les bursts de
  // packs (packs.js) gardent leur motif propre, plus long.
  document.addEventListener('pointerdown', (e) => {
    const target = e.target.closest?.('button, [role="radio"], [role="switch"]');
    if (target && !target.disabled) triggerHaptic(8);
  }, { passive: true });

  document.addEventListener('ori-storage-error', (event) => {
    const kind = event.detail?.kind;
    // DAT-04 (I7) : quota localStorage atteint → message explicite et actionnable.
    if (kind === 'history-quota') {
      showToast(event.detail?.saved
        ? 'Session conservée. Une partie du stockage local est pleine : exporte tes données avant de supprimer d’anciennes sessions.'
        : 'Session non sauvegardée : le stockage des scores est plein. Exporte tes données puis libère des sessions dans les réglages.', 6000);
    } else if (kind === 'history') {
      showToast(event.detail?.saved
        ? 'Session conservée. Une partie du stockage local est indisponible : exporte tes données par précaution.'
        : 'Session non sauvegardée : stockage local indisponible.', 6000);
    }
  });

  document.addEventListener('ori-route-changed', (event) => {
    if (event.detail?.screen === 'home') {
      clearActiveChallenge();
      renderHome();
      renderRecommended();
    }
  });

  document.addEventListener('ori-data-changed', () => {
    if (router.current === 'home') { renderHome(); renderRecommended(); }
    syncRadioGroups();
  });
  let dayTimer;
  const refreshDay = () => {
    clearTimeout(dayTimer);
    if (router.current === 'home') { renderDaily(); renderStreak(); }
    dayTimer = setTimeout(refreshDay, nextTahitiDayDelay());
  };
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) refreshDay();
  });
  refreshDay();

  // PWA (Feature 6) — le manifest.json est lié statiquement dans index.html
  registerSW();
  listenInstallPrompt((e) => {
    document.querySelector('#set-install')?.classList.remove('hidden');
    void e;
  });

  // Diagnostic caméra : actif uniquement avec ?debug=camera dans l'URL.
  // Aucun coût en fonctionnement normal (un simple test de paramètre).
  maybeEnableCameraDebug();

  // Splash court + préchauffage du modèle en tâche de fond (P2.F) :
  // le splash ne bloque plus Home 2.4 s ; le modèle est chargé en idle
  // pour un lancement de session instantané après le préchauffage réussi.
  setTimeout(() => {
    maybeShowOnboarding(() => goToHome());
  }, SPLASH_MS);
  prewarmModel();
}

/** Préchauffe MediaPipe après l'affichage (idle task) — jamais avant geste caméra. */
function prewarmModel() {
  try {
    if (typeof requestIdleCallback === 'function') {
      requestIdleCallback(() => {
        import('./modes.js').then((m) => m.loadModel()).catch(() => { /* échec silencieux : retentative au lancement */ });
      }, { timeout: 4000 });
    } else {
      setTimeout(() => {
        import('./modes.js').then((m) => m.loadModel()).catch(() => { /* idem */ });
      }, 1500);
    }
  } catch { /* préchauffage optionnel */ }
}

function startApp() {
  const ver = document.querySelector('.splash-version');
  if (ver) ver.textContent = `v${VERSION}`;
  init();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', startApp, { once: true });
} else {
  startApp();
}
