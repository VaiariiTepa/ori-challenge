/* ============================================================
   ORI-CHALLENGE — HISTORY (Feature 5)
   Source : ROADMAP Feature 5, PLAN-REFONTE §4.1 Historique
   Liste chronologique, filtres par mode, swipe gauche =
   supprimer, tap = détail + replay plein écran (IndexedDB).
   ============================================================ */

import { router } from './router.js';
import { deleteSession, listVideos, deleteVideo } from './storage.js';
import { sessionsByMode, MODE_LABELS } from './stats.js';

const $ = (s) => document.querySelector(s);

let currentFilter = 'all';
let currentVideos = [];
let detailSession = null;

function fmtDate(isoStr) {
  try {
    const d = new Date(isoStr);
    return d.toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
  } catch {
    return isoStr || '';
  }
}

function fmtScore(s) {
  if (s.mode === 'fun') return `${s.score ?? 0} pts`;
  return `${s.score ?? 0}`;
}

function modeIcon(mode) {
  return mode === 'challenge' ? '🏆' : mode === 'fun' ? '😂' : '🎵';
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
    wrap.innerHTML = `
      <div class="empty-state">
        <span class="empty-icon">🕘</span>
        <p>Aucune session${currentFilter !== 'all' ? ' dans ce mode' : ''} pour l'instant.</p>
        <p class="empty-hint">Lance un Challenge, un Fun ou un Rythmé !</p>
      </div>`;
    return;
  }

  wrap.innerHTML = '';
  list.forEach((s) => {
    const item = document.createElement('div');
    item.className = 'history-item';
    item.dataset.id = s.id;
    // P1 audit §13 : données stockées rendues via textContent (jamais innerHTML
    // — un localStorage altéré ne peut pas injecter de HTML).
    item.innerHTML = `
      <div class="history-thumb">
        ${modeIcon(s.mode)}
        ${s.recordBreak ? '<span class="history-record">🏆</span>' : ''}
      </div>
      <div class="history-body">
        <div class="history-title"></div>
        <div class="history-sub"></div>
      </div>
      <button class="history-delete" aria-label="Supprimer">🗑️</button>
    `;
    item.querySelector('.history-title').textContent =
      `${MODE_LABELS[s.mode] || s.mode} · ${fmtScore(s)}`;
    item.querySelector('.history-sub').textContent =
      `${fmtDate(s.date)} · ${Math.round((s.duration || 0) / 1000)}s`;

    // Tap → détail
    item.addEventListener('click', (e) => {
      if (e.target.closest('.history-delete')) return;
      openDetail(s);
    });

    // Swipe gauche → supprimer
    let startX = 0, dx = 0;
    item.addEventListener('pointerdown', (e) => {
      startX = e.clientX;
      item.setPointerCapture(e.pointerId);
    });
    item.addEventListener('pointermove', (e) => {
      dx = e.clientX - startX;
      if (dx < 0) item.style.transform = `translateX(${Math.max(dx, -72)}px)`;
    });
    item.addEventListener('pointerup', () => {
      if (dx < -48) {
        item.classList.add('swiping-out');
        setTimeout(() => onDelete(s), 200);
      } else {
        item.style.transform = '';
      }
      dx = 0;
    });

    // Bouton supprimer
    item.querySelector('.history-delete').addEventListener('click', (e) => {
      e.stopPropagation();
      onDelete(s);
    });

    wrap.appendChild(item);
  });
}

async function onDelete(s) {
  deleteSession(s.id);
  // Supprimer la vidéo associée si elle existe (même id)
  if (currentVideos.some((v) => v.id === String(s.id) || v.id === s.id)) {
    try { await deleteVideo(s.id); } catch { /* ignore */ }
  }
  renderHistory();
}

function renderFilters() {
  const wrap = $('#history-filters');
  if (!wrap) return;
  wrap.innerHTML = '';
  for (const f of ['all', 'challenge', 'fun', 'rythme']) {
    const b = document.createElement('button');
    b.className = 'pill' + (currentFilter === f ? ' selected' : '');
    b.textContent = f === 'all' ? 'Tous' : MODE_LABELS[f];
    b.addEventListener('click', () => {
      currentFilter = f;
      renderFilters();
      renderHistory();
    });
    wrap.appendChild(b);
  }
}

/* ---------- Détail + replay plein écran ---------- */

function openDetail(s) {
  detailSession = s;
  $('#detail-mode').textContent = `${MODE_LABELS[s.mode] || s.mode} · ${fmtScore(s)}`;
  $('#detail-date').textContent = fmtDate(s.date);
  $('#detail-cadence').textContent = s.cadence ? `${s.cadence.toFixed(1)} tours/s` : '—';
  $('#detail-regularite').textContent = s.regularity ? `${Math.round(s.regularity * 100)}%` : '—';
  $('#detail-duree').textContent = `${Math.round((s.duration || 0) / 1000)}s`;

  // Replay vidéo depuis IndexedDB si dispo
  const wrap = $('#detail-video');
  const videoEl = $('#detail-video-el');
  const vid = currentVideos.find((v) => v.id === String(s.id) || v.id === s.id);
  if (vid && vid.blob) {
    const url = URL.createObjectURL(vid.blob);
    videoEl.src = url;
    wrap.classList.remove('hidden');
  } else {
    videoEl.removeAttribute('src');
    wrap.classList.add('hidden');
  }

  router.show('history-detail', { transition: 'forward' });
}

function closeDetail() {
  const videoEl = $('#detail-video-el');
  if (videoEl) { videoEl.pause(); videoEl.removeAttribute('src'); }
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
  });
  $('#detail-delete')?.addEventListener('click', async () => {
    if (!detailSession) return;
    deleteSession(detailSession.id);
    if (currentVideos.some((v) => v.id === String(detailSession.id) || v.id === detailSession.id)) {
      try { await deleteVideo(detailSession.id); } catch { /* ignore */ }
    }
    const v = $('#detail-video-el');
    if (v) { v.pause(); v.removeAttribute('src'); }
    router.back(); // retour à l'historique (pop de 'history-detail')
    renderHistory();
  });

  // Nettoyage si on quitte le détail via back matériel / geste
  router.onBack('history-detail', () => {
    const v = $('#detail-video-el');
    if (v) { v.pause(); v.removeAttribute('src'); }
  });
}

export { initHistory, renderHistory, renderFilters };
