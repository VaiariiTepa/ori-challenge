/* ============================================================
   ORI-CHALLENGE — HISTORY (Feature 5)
   Source : ROADMAP Feature 5, PLAN-REFONTE §4.1 Historique
   Liste chronologique, filtres par mode, swipe gauche =
   supprimer, tap = détail + replay plein écran (IndexedDB).
   ============================================================ */

import { router } from './router.js';
import { deleteSession, listVideos, deleteVideo, getSettings } from './storage.js';
import { sessionsByMode, MODE_LABELS } from './stats.js';
import { confirmDialog } from './confirm.js';
import { state } from './state.js';
import { renderConfig } from './challenge.js';
import { showToast } from './toast.js';
import { renderChoicePills } from './ui-controls.js';
import { formatScore, scoreUnit, clearActiveChallenge, formatSessionDuration } from './vs-challenge.js';

const $ = (s) => document.querySelector(s);

let currentFilter = 'all';
let currentVideos = [];
let detailSession = null;
let detailVideoUrl = null;

function fmtDate(isoStr) {
  try {
    const d = new Date(isoStr);
    return d.toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Pacific/Tahiti' });
  } catch {
    return isoStr || '';
  }
}

function fmtScore(s) {
  const metric = s.mode === 'fun' ? 'fun' : s.metric || 'count';
  return `${formatScore(s.score ?? 0, metric)} ${scoreUnit(metric)}`;
}

function modeIcon(mode) {
  return mode === 'challenge' ? '🏆' : mode === 'fun' ? '😂' : '🎵';
}

function emptyHistoryMarkup(filtered = false) {
  return `
    <div class="empty-state">
      <span class="empty-icon" aria-hidden="true">🕘</span>
      <p>Aucune session${filtered ? ' dans ce mode' : ''} pour l'instant.</p>
      <p class="empty-hint">Lance ton premier Sprint pour commencer à voir ta progression.</p>
      <button class="btn-primary history-empty-start" id="history-empty-start">Lancer mon premier Sprint</button>
    </div>`;
}

function bindEmptyHistoryAction() {
  $('#history-empty-start')?.addEventListener('click', () => {
    clearActiveChallenge();
    state.selectMode('challenge');
    renderConfig();
    router.show('config', { transition: 'forward' });
  });
}

async function refreshVideos() {
  try {
    currentVideos = await listVideos();
  } catch {
    currentVideos = [];
  }
}

async function renderHistory() {
  await refreshVideos();
  const list = sessionsByMode(currentFilter);
  const wrap = $('#history-list');
  if (!wrap) return;

  if (list.length === 0) {
    wrap.innerHTML = emptyHistoryMarkup(currentFilter !== 'all');
    bindEmptyHistoryAction();
    return;
  }

  wrap.innerHTML = '';
  list.forEach((s) => {
    const item = document.createElement('div');
    item.className = 'history-item';
    item.dataset.id = s.id;
    // Structure sans imbrication interactive (WCAG nested-interactive) : un
    // bouton natif .history-main pour ouvrir le détail + .history-delete côte
    // à côte dans un wrapper non-interactif. Le div role=button imbriquant un
    // <button> violait axe-core.
    // P1 audit §13 : données stockées rendues via textContent (jamais innerHTML
    // — un localStorage altéré ne peut pas injecter de HTML).
    const main = document.createElement('button');
    main.className = 'history-main';
    main.setAttribute(
      'aria-label',
      `Ouvrir ${MODE_LABELS[s.mode] || s.mode}, score ${fmtScore(s)}, ${fmtDate(s.date)}`
    );
    const thumb = document.createElement('span');
    thumb.className = 'history-thumb';
    thumb.textContent = modeIcon(s.mode);
    thumb.setAttribute('aria-hidden', 'true');
    if (s.recordBreak) {
      const record = document.createElement('span');
      record.className = 'history-record';
      record.textContent = '🏆';
      thumb.appendChild(record);
    }
    const body = document.createElement('span');
    body.className = 'history-body';
    const title = document.createElement('span');
    title.className = 'history-title';
    title.textContent = `${MODE_LABELS[s.mode] || s.mode} · ${fmtScore(s)}`;
    const subtitle = document.createElement('span');
    subtitle.className = 'history-sub';
    subtitle.textContent = `${fmtDate(s.date)} · ${formatSessionDuration(s)} · mesure v${Number(s.metricVersion) || 1}`;
    body.append(title, subtitle);
    main.append(thumb, body);

    const deleteButton = document.createElement('button');
    deleteButton.className = 'history-delete';
    deleteButton.setAttribute('aria-label', 'Supprimer');
    deleteButton.textContent = '🗑️';
    item.append(main, deleteButton);

    // Tap → détail (bouton natif : Enter/Espace gérés par le navigateur)
    main.addEventListener('click', () => {
      openDetail(s);
    });

    // Swipe gauche → confirmer puis supprimer
    // La capture de pointeur n'est prise qu'au PREMIER mouvement (drag) :
    // capturer dès pointerdown redirige le click vers le wrapper (ancêtre
    // commun pointerdown/pointerup) et le bouton .history-main ne le reçoit
    // jamais. Un simple clic reste donc ciblé sur le bouton.
    let startX = 0, dx = 0, capturing = false;
    item.addEventListener('pointerdown', (e) => {
      startX = e.clientX;
      dx = 0;
      capturing = false;
    });
    item.addEventListener('pointermove', (e) => {
      if (!capturing && (e.pointerType !== 'mouse' || e.buttons & 1)) {
        item.setPointerCapture(e.pointerId);
        capturing = true;
      }
      dx = e.clientX - startX;
      if (dx < 0) item.style.transform = `translateX(${Math.max(dx, -72)}px)`;
    });
    const resetSwipe = () => {
      item.style.transform = '';
      dx = 0;
    };
    item.addEventListener('pointerup', () => {
      if (dx < -48) {
        item.classList.add('swiping-out');
        setTimeout(() => onDelete(s), 200);
      } else {
        item.style.transform = '';
      }
      dx = 0;
    });
    item.addEventListener('pointercancel', resetSwipe);
    item.addEventListener('lostpointercapture', resetSwipe);

    // Bouton supprimer
    deleteButton.addEventListener('click', (e) => {
      e.stopPropagation();
      onDelete(s);
    });

    wrap.appendChild(item);
  });
}

/** Suppression individuelle : les agrégats restent conservés par le stockage. */
async function confirmAndDeleteSession(s) {
  const ok = await confirmDialog({
    title: 'Supprimer cette session ?',
    text: `${MODE_LABELS[s.mode] || s.mode} · ${fmtScore(s)} · ${fmtDate(s.date)}. Le détail et son replay associé seront supprimés. Tes cumuls, XP et records sont conservés. Cette action est irréversible.`,
    confirmLabel: 'Supprimer'
  });
  if (!ok) return false;
  try {
    // Ne pas effacer le replay tant que la suppression du détail n'est pas durable.
    await deleteSession(s.id);
  } catch (error) {
    showToast(error?.message || 'Suppression non enregistrée : stockage indisponible.', 6000);
    return false;
  }
  if (currentVideos.some((v) => v.id === String(s.id) || v.id === s.id)) {
    try { await deleteVideo(s.id); }
    catch {
      showToast('Détail de session supprimé, mais le replay n’a pas pu être effacé. Tes cumuls et records sont conservés.', 6000);
      return true;
    }
  }
  showToast('Détail de session supprimé. Tes cumuls et records sont conservés.');
  return true;
}

async function onDelete(s) {
  if (!await confirmAndDeleteSession(s)) {
    // Un swipe ne doit pas laisser la ligne masquée après annulation ou échec.
    $('#history-list')?.querySelectorAll('.history-item').forEach((item) => {
      if (String(item.dataset.id) !== String(s.id)) return;
      item.classList.remove('swiping-out');
      item.style.transform = '';
    });
    return;
  }
  await renderHistory();
}

function renderFilters() {
  renderChoicePills($('#history-filters'),
    ['all', 'challenge', 'fun', 'rythme'].map((value) => ({ value, label: value === 'all' ? 'Tous' : MODE_LABELS[value] })),
    (value) => currentFilter === value,
    (value) => { currentFilter = value; renderFilters(); void renderHistory(); });
}

/* ---------- Détail + replay plein écran ---------- */

function openDetail(s) {
  releaseDetailVideo();
  detailSession = s;
  $('#detail-mode').textContent = `${MODE_LABELS[s.mode] || s.mode} · ${fmtScore(s)}`;
  $('#detail-date').textContent = `${fmtDate(s.date)} · heure de Tahiti · mesure v${Number(s.metricVersion) || 1}`;
  $('#detail-cadence').textContent = s.cadence ? `${s.cadence.toFixed(1)} tours/s` : '—';
  $('#detail-regularite').textContent = s.regularity ? `${Math.round(s.regularity * 100)}%` : '—';
  $('#detail-duree').textContent = formatSessionDuration(s);

  // Replay vidéo depuis IndexedDB si dispo
  const wrap = $('#detail-video');
  const videoEl = $('#detail-video-el');
  const vid = currentVideos.find((v) => v.id === String(s.id) || v.id === s.id);
  if (vid && vid.blob) {
    detailVideoUrl = URL.createObjectURL(vid.blob);
    videoEl.src = detailVideoUrl;
    videoEl.loop = getSettings().loopVideo !== false;
    wrap.classList.remove('hidden');
    $('#detail-video-empty')?.classList.add('hidden');
  } else {
    videoEl.removeAttribute('src');
    wrap.classList.add('hidden');
    $('#detail-video-empty')?.classList.remove('hidden');
  }

  router.show('history-detail', { transition: 'forward' });
}

function releaseDetailVideo() {
  const videoEl = $('#detail-video-el');
  if (videoEl) { videoEl.pause(); videoEl.removeAttribute('src'); }
  if (detailVideoUrl) {
    URL.revokeObjectURL(detailVideoUrl);
    detailVideoUrl = null;
  }
}

function closeDetail() {
  releaseDetailVideo();
  detailSession = null;
  router.back();
}

/* ---------- Init ---------- */

function initHistory() {
  $('#history-back')?.addEventListener('click', () => router.back());
  $('#detail-back')?.addEventListener('click', closeDetail);
  $('#detail-fullscreen')?.addEventListener('click', () => {
    const v = $('#detail-video-el');
    if (!v.src) return;
    if (v.requestFullscreen) v.requestFullscreen();
    else if (v.webkitEnterFullscreen) v.webkitEnterFullscreen();
    else showToast('Le plein écran n’est pas disponible sur ce navigateur.');
  });
  $('#detail-delete')?.addEventListener('click', async () => {
    const session = detailSession;
    if (!session || !await confirmAndDeleteSession(session)) return;
    releaseDetailVideo();
    detailSession = null;
    router.back(); // retour à l'historique (pop de 'history-detail')
    await renderHistory();
  });

  // Nettoyage si on quitte le détail via back matériel / geste
  router.onBack('history-detail', () => {
    releaseDetailVideo();
    detailSession = null;
  });
}

export { initHistory, renderHistory, renderFilters };
