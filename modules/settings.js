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
  getSettings, trySaveSettings,
  getCalibration, clearCalibration,
  getName, setName,
  clearHistory, clearVideos, getVideoStorageUsage, formatBytes,
  getStorageEstimate,
  exportStatsPayload, previewStatsImport, importStatsPayload, readStatsFile, purgeAllData, KEYS
} from './storage.js';
import { exportFileName } from './stats.js';
import { copyText } from './share.js';
import { updatePackTriggers } from './packs.js';
import { showOnboarding } from './onboarding.js';
import { showToast } from './toast.js';
import { setMusicVolume, setEffectsVolume } from './audio.js';
import { canInstall, promptInstall, refreshOfflineStatus } from './pwa.js';
import { confirmDialog, chooseImportMode } from './confirm.js';
import { renderConfig } from './challenge.js';
import { CALIBRATION_SIGNAL_VERSION } from './measurement-version.js';
import { prepareDiagnostic } from './diagnostic-collect.js';

const $ = (s) => document.querySelector(s);

/* Palettes de couleurs (2026-08-16) — cf. design-system.css [data-palette].
   Hibiscus = défaut. L'identifiant sert de clé de stockage ET d'attribut
   data-palette sur <html>. */
const PALETTES = ['hibiscus', 'moana', 'afi', 'fetia', 'ahi'];

// Même valeur générée depuis package.json pour le splash et les réglages.
const VERSION = globalThis.document?.querySelector?.('meta[name="application-version"]')?.content || 'inconnue';

const NAME_MAX_LENGTH = 24; // DAT-23 : même borne que storage.setName
const EXPORT_URL_REVOKE_MS = 15000;

/**
 * DAT-10 : persiste un réglage et signale l'échec (stockage plein ou
 * indisponible) au lieu de l'ignorer. Renvoie les réglages fusionnés.
 */
function saveSettings(patch) {
  const { ok, settings } = trySaveSettings(patch);
  if (!ok) showToast('Réglage appliqué mais non enregistré : stockage indisponible.');
  return settings;
}

/* ---------- Rendu ---------- */

function renderSettings() {
  const s = getSettings();

  setToggle('set-sound', s.sound);
  setToggle('set-haptics', s.haptics);
  setToggle('set-loop', s.loopVideo);
  setToggle('set-record-replay', s.recordReplay !== false);
  setToggle('set-motion', s.reducedMotion);
  setToggle('set-dark', s.darkMode !== false);
  setToggle('set-ghost', s.ghostMode !== false);
  document.querySelectorAll('.palette-swatch').forEach((btn) => {
    const active = (PALETTES.includes(s.palette) ? s.palette : 'hibiscus') === btn.dataset.palette;
    btn.setAttribute('aria-checked', String(active));
    btn.classList.toggle('active', active);
  });
  renderPoseModel(s.poseModel);
  setRange('set-music-volume', Number(s.musicVolume ?? 0.9) * 100);
  setRange('set-effects-volume', Number(s.effectsVolume ?? 1) * 100);
  $('#set-name').value = getName();
  $('#set-version').textContent = `v${VERSION}`;

  const cal = getCalibration();
  const calStatus = $('#set-cal-status');
  if (calStatus) {
    calStatus.textContent = !cal ? 'Non calibré'
      : cal.signalVersion !== CALIBRATION_SIGNAL_VERSION ? 'Nouvelle calibration nécessaire après la mise à jour'
      : `Calibré le ${new Date(cal.timestamp).toLocaleDateString('fr-FR')} · amplitude ${(cal.calAmp * 100).toFixed(0)}%`;
  }

  renderHttpsGuide();
  applySettingsEffects(s);
  updatePackTriggers();
  renderStorageUsage();
  void refreshOfflineStatus(s.poseModel);
  $('#set-install')?.classList.toggle('hidden', !canInstall());
  setAdvancedSettings(false);
}

function setAdvancedSettings(open) {
  const panel = $('#settings-advanced');
  const button = $('#settings-advanced-toggle');
  if (!panel || !button) return;
  panel.hidden = !open;
  button.setAttribute('aria-expanded', String(open));
  button.innerHTML = `${open ? 'Masquer' : 'Afficher'} les réglages avancés <span aria-hidden="true">${open ? '⌃' : '⌄'}</span>`;
}

/* ---------- Qualité d'analyse (modèle de pose) ---------- */

// P2-6 : 'lite' est précaché et démarre immédiatement ; 'full' est plus
// précis mais pèse ~9,4 Mo, téléchargés à la demande puis mis en cache (il
// est servi depuis la même origine, jamais depuis un CDN).
const POSE_MODEL_HINTS = {
  lite: 'Équilibré — modèle inclus dans la préparation hors ligne',
  full: 'Précis — ~9 Mo téléchargés au premier lancement ; disponibilité hors ligne vérifiée ci-dessous'
};

function renderPoseModel(value) {
  const model = value === 'full' ? 'full' : 'lite';
  document.querySelectorAll('#set-pose-model [data-pose-model]').forEach((btn) => {
    const active = btn.dataset.poseModel === model;
    btn.setAttribute('aria-checked', String(active));
    btn.classList.toggle('selected', active);
  });
  const hint = $('#set-pose-model-hint');
  if (hint) hint.textContent = POSE_MODEL_HINTS[model];
}

function setToggle(id, on) {
  const el = $(`#${id}`);
  if (el) el.setAttribute('aria-checked', String(on));
}

function getToggle(id) {
  const el = $(`#${id}`);
  return el ? el.getAttribute('aria-checked') === 'true' : false;
}

function setRange(id, value) {
  const input = $(`#${id}`);
  const display = $(`#${id}-value`);
  if (input) input.value = String(Math.round(value));
  if (display) display.textContent = `${Math.round(value)}%`;
}

function applySettingsEffects(settings = getSettings()) {
  document.documentElement.dataset.motion = settings.reducedMotion ? 'reduced' : 'full';
  document.documentElement.dataset.theme = settings.darkMode === false ? 'light' : 'dark';
  document.documentElement.dataset.palette = PALETTES.includes(settings.palette)
    ? settings.palette
    : 'hibiscus';
  document.querySelectorAll('#replay-video, #detail-video-el').forEach((video) => {
    video.loop = settings.loopVideo !== false;
  });
}

async function renderStorageUsage() {
  const el = $('#set-storage-usage');
  if (!el) return;
  try {
    const usage = await getVideoStorageUsage();
    let text = `Vidéos : ${usage.count} · ${formatBytes(usage.bytes)} utilisés (limite automatique : 5 vidéos)`;
    // P4 : estimation usage/quota globale du navigateur (utile si les vidéos
    // approchent de la limite — l'éviction est alors possible).
    const estimate = await getStorageEstimate();
    if (estimate?.quota) {
      const pct = Math.round((estimate.usage / estimate.quota) * 100);
      text += ` · Stockage : ${formatBytes(estimate.usage)} / ${formatBytes(estimate.quota)} (${pct}%)`;
    }
    el.textContent = text;
  } catch {
    el.textContent = 'Vidéos : stockage indisponible sur ce navigateur.';
  }
}

async function downloadStats() {
  const data = await exportStatsPayload();
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = exportFileName('stats', 'json');
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), EXPORT_URL_REVOKE_MS);
}

/* ---------- L8 : diagnostic technique, local et à la demande ---------- */

let diagnosticText = '';

function setDiagnosticStatus(text) {
  const status = $('#set-diagnostic-status');
  if (status) status.textContent = text;
}

async function onPrepareDiagnostic() {
  const button = $('#set-diagnostic-prepare');
  if (button) button.disabled = true;
  try {
    const { text } = await prepareDiagnostic();
    diagnosticText = text;
    const preview = $('#set-diagnostic-preview');
    if (preview) { preview.textContent = text; preview.hidden = false; }
    const actions = $('#set-diagnostic-actions');
    if (actions) actions.hidden = false;
    setDiagnosticStatus('Diagnostic prêt. Vérifie son contenu avant de le transmettre.');
  } catch {
    setDiagnosticStatus('Diagnostic indisponible pour le moment. Réessaie.');
  } finally {
    if (button) button.disabled = false;
  }
}

async function onCopyDiagnostic() {
  if (!diagnosticText) return;
  const result = await copyText(diagnosticText);
  setDiagnosticStatus(result.ok ? 'Diagnostic copié.' : 'Copie impossible : sélectionne le texte de l’aperçu pour le copier.');
}

function onDownloadDiagnostic() {
  if (!diagnosticText) return;
  const blob = new Blob([diagnosticText], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = exportFileName('diagnostic', 'json');
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), EXPORT_URL_REVOKE_MS);
  setDiagnosticStatus('Fichier de diagnostic enregistré sur cet appareil.');
}

function bindToggle(id, apply) {
  const el = $(`#${id}`);
  if (!el) return;
  el.addEventListener('click', () => {
    const on = getToggle(id);
    el.setAttribute('aria-checked', String(!on));
    apply(!on);
    applySettingsEffects();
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
    $('#set-https-copy')?.addEventListener('click', async () => {
      // SEC-09 : Clipboard API → repli execCommand → lien affiché sélectionnable.
      const res = await copyText(location.href);
      if (res.ok) { showToast('Lien copié'); return; }
      showSelectableLink(el, location.href);
      showToast('Copie impossible : sélectionne le lien affiché pour le copier.');
    });
  }
}

/** Affiche le lien dans un champ en lecture seule, déjà sélectionné. */
function showSelectableLink(container, href) {
  let input = container.querySelector('.https-link');
  if (!input) {
    input = document.createElement('input');
    input.type = 'text';
    input.readOnly = true;
    input.className = 'settings-input https-link';
    input.setAttribute('aria-label', 'Lien de l’application');
    container.appendChild(input);
  }
  input.value = href; // propriété value : aucune interprétation HTML
  input.focus();
  input.select();
}

/* ---------- Init ---------- */

function initSettings() {
  $('#settings-back')?.addEventListener('click', () => router.back());
  $('#settings-advanced-toggle')?.addEventListener('click', () => {
    setAdvancedSettings($('#settings-advanced')?.hidden);
  });

  bindToggle('set-sound', (v) => saveSettings({ sound: v }));
  bindToggle('set-haptics', (v) => saveSettings({ haptics: v }));
  bindToggle('set-loop', (v) => saveSettings({ loopVideo: v }));
  bindToggle('set-record-replay', (on) => saveSettings({ recordReplay: on }));
  bindToggle('set-motion', (on) => saveSettings({ reducedMotion: on }));
  bindToggle('set-ghost', (on) => saveSettings({ ghostMode: on }));
  bindToggle('set-dark', (on) => {
    saveSettings({ darkMode: on });
    document.documentElement.dataset.theme = on ? 'dark' : 'light';
  });

  // Qualité d'analyse : changer de modèle impose de recharger le landmarker,
  // sinon l'ancien resterait en mémoire jusqu'à la fermeture de la caméra.
  document.querySelectorAll('#set-pose-model [data-pose-model]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const model = btn.dataset.poseModel === 'full' ? 'full' : 'lite';
      const previous = getSettings().poseModel;
      if (previous === model) return;
      saveSettings({ poseModel: model });
      renderPoseModel(model);
      void refreshOfflineStatus(model);
      // Événement plutôt qu'import direct de modes.js : évite de charger le
      // moteur de pose (et ses effets de bord) depuis l'écran de réglages.
      try {
        document.dispatchEvent(new CustomEvent('ori-pose-model-changed', { detail: { model } }));
      } catch { /* DOM facultatif */ }
    });
  });

  $('#set-palettes')?.addEventListener('click', (e) => {
    const btn = e.target.closest('.palette-swatch');
    if (!btn || !PALETTES.includes(btn.dataset.palette)) return;
    const s = saveSettings({ palette: btn.dataset.palette });
    applySettingsEffects(s);
    document.querySelectorAll('.palette-swatch').forEach((b) => {
      const active = b === btn;
      b.setAttribute('aria-checked', String(active));
      b.classList.toggle('active', active);
    });
  });

  $('#set-music-volume')?.addEventListener('input', (e) => {
    const value = Math.max(0, Math.min(100, Number(e.target.value) || 0));
    setMusicVolume(value / 100);
    saveSettings({ musicVolume: value / 100 });
    setRange('set-music-volume', value);
  });
  $('#set-effects-volume')?.addEventListener('input', (e) => {
    const value = Math.max(0, Math.min(100, Number(e.target.value) || 0));
    setEffectsVolume(value / 100);
    saveSettings({ effectsVolume: value / 100 });
    setRange('set-effects-volume', value);
  });

  // Nom du danseur (DAT-23 : borné à 24 caractères, valeur réellement stockée réaffichée)
  const nameInput = $('#set-name');
  if (nameInput) nameInput.maxLength = NAME_MAX_LENGTH;
  nameInput?.addEventListener('change', (e) => {
    const name = (e.target.value || '').trim();
    if (name && !setName(name)) showToast('Nom non enregistré : stockage indisponible.');
    e.target.value = getName();
  });

  // DAT-21 : réglages modifiés dans un autre onglet → thème/palette resynchronisés.
  document.addEventListener('ori-data-changed', (event) => {
    const key = event.detail?.key;
    if (key === KEYS.settings || key === null) applySettingsEffects();
  });

  // Calibration : re-calibrer (retour au flux Challenge) + reset
  $('#set-recal')?.addEventListener('click', () => {
    if (!clearCalibration()) showToast('Nouvelle calibration requise ; l’effacement de l’ancienne copie n’a pas pu être enregistré.');
    state.set({ isCalibrated: false }); // P2-7 : état global synchronisé
    state.selectMode('challenge'); // l'écran config affiché est celui du Challenge
    renderConfig();
    router.show('config', { transition: 'forward' });
  });
  // P3c : politique de confirmation unifiée — le reset calibration est une
  // action destructive comme « Vider l'historique »/« Vider mes données »,
  // il confirme donc lui aussi avant d'effacer la calibration.
  $('#set-cal-reset')?.addEventListener('click', async () => {
    if (!await confirmDialog({
      title: 'Réinitialiser la calibration ?',
      text: 'Ta calibration sera supprimée et tu devras recalibrer avant ta prochaine session.',
      confirmLabel: 'Réinitialiser'
    })) return;
    if (!clearCalibration()) showToast('Calibration non entièrement supprimée : stockage indisponible.');
    state.set({ isCalibrated: false }); // P2-7 : état global synchronisé
    renderSettings();
  });

  // Onboarding : rejouer — §13 : s'ouvre immédiatement, sans rechargement.
  $('#set-onboarding')?.addEventListener('click', () => {
    showOnboarding(() => router.show('home', { transition: 'back' }));
  });

  $('#set-install')?.addEventListener('click', async (event) => {
    const button = event.currentTarget;
    button.disabled = true;
    try {
      const result = await promptInstall();
      if (result.outcome === 'accepted') showToast('Application installée');
    } finally {
      button.disabled = false;
      renderSettings();
    }
  });

  // Données : vider l'historique (+ vidéos liées, avec confirmation)
  $('#set-clear-history')?.addEventListener('click', async () => {
    if (!await confirmDialog({ title: 'Vider l’historique ?', text: 'Sessions, vidéos, records, XP, temps de danse et boosts Fun seront remis à zéro. Tes réglages et ta calibration seront conservés.', confirmLabel: 'Vider l’historique' })) return;
    // P0-1 : attend le miroir IDB (best-effort) et signale un échec éventuel
    let historyOk = true;
    try {
      const hRes = await clearHistory();
      if (hRes && hRes.ok === false) historyOk = false;
    } catch {
      historyOk = false;
    }
    let videosOk = true;
    try { await clearVideos(); } catch { videosOk = false; }
    renderSettings();
    if (!historyOk && !videosOk) showToast('Suppression incomplète : historique et vidéos à vérifier (stockage indisponible)');
    else if (!historyOk) showToast('Suppression incomplète de l’historique : stockage indisponible');
    else showToast(videosOk ? 'Historique effacé' : 'Historique effacé, vidéos non supprimées (stockage indisponible)');
  });

  // §5.10 — purge globale « Vider mes données » : historique + vidéos + calibration + préférences + nom
  $('#set-purge-all')?.addEventListener('click', async () => {
    if (!await confirmDialog({ title: 'Vider toutes tes données ?', text: 'Historique, vidéos, calibration, préférences et nom seront supprimés.', confirmLabel: 'Vider mes données' })) return;
    const res = await purgeAllData();
    state.set({ isCalibrated: false }); // P2-7 : état global synchronisé
    // Préférences purgées → thème par défaut (sombre)
    document.documentElement.dataset.theme = 'dark';
    applySettingsEffects();
    renderSettings();
    if (res.ok) showToast('Toutes tes données ont été effacées');
    else {
      const remaining = [!res.localStorageCleared && 'préférences ou données locales',
        !res.historyCleared && 'historique', !res.videosCleared && 'vidéos'].filter(Boolean);
      showToast(`Suppression incomplète : ${remaining.join(', ')} à vérifier. Stockage indisponible.`);
    }
  });

  $('#set-clear-videos')?.addEventListener('click', async (event) => {
    if (!await confirmDialog({ title: 'Supprimer les vidéos ?', text: 'Les statistiques resteront intactes.', confirmLabel: 'Supprimer les vidéos' })) return;
    const button = event.currentTarget;
    button.disabled = true;
    try {
      await clearVideos();
      showToast('Vidéos supprimées ; statistiques conservées');
    } catch {
      showToast('Impossible de supprimer les vidéos : stockage indisponible');
    } finally {
      button.disabled = false;
      renderStorageUsage();
    }
  });

  $('#set-export-stats')?.addEventListener('click', downloadStats);
  $('#set-diagnostic-prepare')?.addEventListener('click', onPrepareDiagnostic);
  $('#set-diagnostic-copy')?.addEventListener('click', onCopyDiagnostic);
  $('#set-diagnostic-download')?.addEventListener('click', onDownloadDiagnostic);
  $('#set-import-stats')?.addEventListener('click', () => $('#set-import-stats-file')?.click());
  $('#set-import-stats-file')?.addEventListener('change', async (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    const button = $('#set-import-stats');
    if (button) button.disabled = true;
    try {
      // DAT-12 / SEC-10 : taille contrôlée avant lecture, JSON validé.
      const payload = await readStatsFile(file);
      const preview = await previewStatsImport(payload);
      const mode = await chooseImportMode({ empty: preview.existing === 0,
        text: `${preview.imported} session(s) dans le fichier. Fusionner ajoute ${preview.added} session(s) et conserve ton nom et tes réglages (${preview.duplicates} doublon(s) ignoré(s)). ${preview.evicted ? `La limite de 200 sessions retirera les ${preview.evicted} plus anciennes de l’historique détaillé. ` : ''}${preview.existing ? `Remplacer retire les ${preview.existing} session(s) actuelles et ` : 'Restaurer le profil ' }reprend le nom, les réglages et la progression du fichier. Une nouvelle calibration sera nécessaire. Les vidéos ne sont pas importées.`
      });
      if (mode === null) return;
      const merge = mode === 'merge';
      const previousModel = getSettings().poseModel;
      // Erreurs réelles (format, version, quota…) remontées telles quelles.
      const result = await importStatsPayload(payload, { merge });
      if (result.calibrationReset) state.set({ isCalibrated: false });
      const settings = getSettings();
      setMusicVolume(settings.musicVolume);
      setEffectsVolume(settings.effectsVolume);
      if (settings.poseModel !== previousModel) document.dispatchEvent(new CustomEvent('ori-pose-model-changed', { detail: { model: settings.poseModel } }));
      showToast(result.warnings.length ? 'Sessions importées ; certains réglages n’ont pas pu être enregistrés. Vérifie ton profil.' : merge
        ? `Statistiques importées (fusion : ${result.imported ?? 0} nouvelle(s) session(s))`
        : 'Profil restauré ; une nouvelle calibration sera nécessaire.');
      renderSettings();
    } catch (error) {
      showToast(error?.message || 'Import impossible : fichier invalide.');
    } finally {
      if (button) button.disabled = false;
      event.target.value = '';
    }
  });
}

export { initSettings, renderSettings, applySettingsEffects, VERSION };
