/* ============================================================
   ORI-CHALLENGE — SETTINGS (Feature 6)
   Source : ROADMAP Feature 6, PLAN-REFONTE §5.6
   Écran Paramètres : sections Calibration / Audio / Vidéo /
   Accessibilité / Données, toggles, actions destructives avec
   confirmation, guide HTTPS (critère CP-07).
   ============================================================ */

import { router } from './router.js';
import { state } from './state.js';
import {
  getSettings, saveSettings,
  getCalibration, clearCalibration,
  getName, setName,
  isOnboardingDone, markOnboardingDone,
  clearHistory, clearVideos, purgeAllData
} from './storage.js';
import { updatePackTriggers } from './packs.js';
import { showOnboarding } from './onboarding.js';
import { showToast } from './toast.js';

const $ = (s) => document.querySelector(s);

const VERSION = '0.3.0';

/* ---------- Rendu ---------- */

function renderSettings() {
  const s = getSettings();

  setToggle('set-sound', s.sound);
  setToggle('set-haptics', s.haptics);
  setToggle('set-loop', s.loopVideo);
  setToggle('set-motion', s.reducedMotion);
  setToggle('set-dark', s.darkMode !== false);
  $('#set-name').value = getName();
  $('#set-version').textContent = `v${VERSION}`;

  const cal = getCalibration();
  const calStatus = $('#set-cal-status');
  if (calStatus) {
    calStatus.textContent = cal
      ? `Calibré le ${new Date(cal.timestamp).toLocaleDateString('fr-FR')} · amplitude ${(cal.calAmp * 100).toFixed(0)}%`
      : 'Non calibré';
  }

  renderHttpsGuide();
  updatePackTriggers();
}

function setToggle(id, on) {
  const el = $(`#${id}`);
  if (el) el.setAttribute('aria-checked', String(on));
}

function getToggle(id) {
  const el = $(`#${id}`);
  return el ? el.getAttribute('aria-checked') === 'true' : false;
}

function bindToggle(id, apply) {
  const el = $(`#${id}`);
  if (!el) return;
  el.addEventListener('click', () => {
    const on = getToggle(id);
    el.setAttribute('aria-checked', String(!on));
    apply(!on);
  });
}

/* ---------- Guide HTTPS (CP-07) ---------- */

function renderHttpsGuide() {
  const el = $('#set-https');
  if (!el) return;
  const secure = window.isSecureContext === true;
  const localhost = location.hostname === 'localhost' || location.hostname === '127.0.0.1';
  if (secure || localhost) {
    el.innerHTML = '<span class="https-ok">✓ Contexte sécurisé</span>';
  } else {
    el.innerHTML = `
      <span class="https-warn">⚠️ Caméra et audio nécessitent HTTPS</span>
      <button class="btn-secondary https-copy" id="set-https-copy">Copier le lien</button>`;
    $('#set-https-copy')?.addEventListener('click', () => {
      navigator.clipboard?.writeText(location.href).catch(() => {});
    });
  }
}

/* ---------- Init ---------- */

function initSettings() {
  $('#settings-back')?.addEventListener('click', () => router.back());

  bindToggle('set-sound', (v) => saveSettings({ sound: v }));
  bindToggle('set-haptics', (v) => saveSettings({ haptics: v }));
  bindToggle('set-loop', (v) => saveSettings({ loopVideo: v }));
  bindToggle('set-motion', (v) => saveSettings({ reducedMotion: v }));
  bindToggle('set-dark', (v) => {
    saveSettings({ darkMode: v });
    document.documentElement.dataset.theme = v ? 'dark' : 'light';
  });

  // Nom du danseur
  $('#set-name')?.addEventListener('change', (e) => {
    const name = (e.target.value || '').trim();
    if (name) setName(name);
  });

  // Calibration : re-calibrer (retour au flux Challenge) + reset
  $('#set-recal')?.addEventListener('click', () => {
    clearCalibration();
    state.set({ isCalibrated: false }); // P2-7 : état global synchronisé
    state.selectMode('challenge'); // l'écran config affiché est celui du Challenge
    router.show('config', { transition: 'forward' });
  });
  $('#set-cal-reset')?.addEventListener('click', () => {
    clearCalibration();
    state.set({ isCalibrated: false }); // P2-7 : état global synchronisé
    renderSettings();
  });

  // Onboarding : rejouer — §13 : s'ouvre immédiatement, sans rechargement.
  $('#set-onboarding')?.addEventListener('click', () => {
    showOnboarding(() => router.show('home', { transition: 'back' }));
  });

  // Données : vider l'historique (+ vidéos liées, avec confirmation)
  $('#set-clear-history')?.addEventListener('click', async () => {
    if (!confirm('Vider tout l’historique ? Cette action est irréversible.')) return;
    clearHistory();
    let videosOk = true;
    try { await clearVideos(); } catch { videosOk = false; }
    renderSettings();
    showToast(videosOk ? 'Historique effacé' : 'Historique effacé, vidéos non supprimées (stockage indisponible)');
  });

  // §5.10 — purge globale « Vider mes données » : historique + vidéos + calibration + préférences + nom
  $('#set-purge-all')?.addEventListener('click', async () => {
    if (!confirm('Vider TOUTES mes données (historique, vidéos, calibration, préférences, nom) ?\nCette action est irréversible.')) return;
    const res = await purgeAllData();
    state.set({ isCalibrated: false }); // P2-7 : état global synchronisé
    renderSettings();
    // Préférences purgées → thème par défaut (sombre)
    document.documentElement.dataset.theme = 'dark';
    showToast(res.videosCleared
      ? 'Toutes tes données ont été effacées'
      : 'Données locales effacées ; vidéos non supprimées (stockage indisponible)');
  });
}

export { initSettings, renderSettings, VERSION };
