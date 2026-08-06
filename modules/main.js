/* ============================================================
   ORI-CHALLENGE — MAIN (orchestrateur)
   Splash → Home + navigation + rendu cards modes + défi du jour
   + branchement du mode Challenge (Feature 2).
   ============================================================ */

import { state, MODES } from './state.js';
import { router } from './router.js';
import { getSettings, getRecord } from './storage.js';
import { initChallenge, renderConfig } from './challenge.js';
import { initRythme, renderRythmeConfig } from './rythme.js';
import { initFun, renderFunConfig } from './fun.js';
import { initViews, openStats, openHistory } from './views.js';
import { initHistory } from './history.js';
import { initSettings, renderSettings } from './settings.js';
import { initOnboarding, maybeShowOnboarding } from './onboarding.js';
import { injectManifest, registerSW, listenInstallPrompt } from './pwa.js';

const VERSION = '0.2.0';
const SPLASH_MS = 2400;

/* ---------- Rendu Home ---------- */

function renderHome() {
  const strip = document.getElementById('mode-strip');
  if (!strip) return;
  strip.innerHTML = '';

  for (const id of Object.keys(MODES)) {
    const m = MODES[id];
    const record = getRecord(id);

    const card = document.createElement('button');
    card.className = 'mode-card';
    card.dataset.mode = id;
    card.setAttribute('aria-label', m.name);
    card.innerHTML = `
      <span class="mode-card-emoji">${m.emoji}</span>
      <span class="mode-card-body">
        <span class="mode-card-title">${m.name}</span>
        <span class="mode-card-sub">${m.tagline}${record > 0 ? ` · Record : ${record}` : ''}</span>
      </span>
      <span class="mode-card-chevron" aria-hidden="true">›</span>
    `;
    card.addEventListener('click', () => onSelectMode(m.id));
    strip.appendChild(card);
  }
}

function renderDaily() {
  const title = document.getElementById('daily-title');
  const hint = document.getElementById('daily-hint');
  if (!title || !hint) return;

  const n = 20 + Math.floor(Math.random() * 41); // 20-60
  title.textContent = `${n} en 15s`;
  hint.textContent = 'Pure suggestion — danse comme tu veux 🌺';
}

/* ---------- Navigation / actions ---------- */

function onSelectMode(modeId) {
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
  document.querySelectorAll('[data-action]').forEach((el) => {
    el.addEventListener('click', () => {
      const a = el.dataset.action;
      switch (a) {
        case 'settings':
          renderSettings();
          router.show('settings', { transition: 'forward' });
          break;
        case 'daily':
          renderDaily();
          showToast('Nouveau défi du jour ! 🌺');
          break;
        case 'nav-stats':
          openStats();
          break;
        case 'nav-history':
          openHistory();
          break;
        case 'nav-magic':
          showToast('Mode Magique — à venir (Feature 7)');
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

/* ---------- Toast ---------- */

let _toastTimer = null;
function showToast(msg) {
  const t = document.getElementById('toast');
  if (!t) return;
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(_toastTimer);
  _toastTimer = setTimeout(() => t.classList.remove('show'), 2200);
}

/* ---------- Démarrage ---------- */

function goToHome() {
  router.show('home', { transition: 'forward' });
}

function init() {
  const s = getSettings();
  document.documentElement.dataset.theme = s.darkMode === false ? 'light' : 'dark';

  renderHome();
  renderDaily();
  bindActions();
  initChallenge();
  initRythme();
  initFun();
  initViews();
  initHistory();
  initSettings();
  initOnboarding();

  // PWA (Feature 6)
  injectManifest();
  registerSW();
  listenInstallPrompt((e) => {
    // Prompt d'installation — v1 : silencieux, géré par le navigateur
    void e;
  });

  setTimeout(() => {
    maybeShowOnboarding(() => goToHome());
  }, SPLASH_MS);
}

// Version sur splash
document.addEventListener('DOMContentLoaded', () => {
  const ver = document.querySelector('.splash-version');
  if (ver) ver.textContent = `v${VERSION}`;
  init();
});