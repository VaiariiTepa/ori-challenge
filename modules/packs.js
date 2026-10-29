/* ============================================================
   ORI-CHALLENGE — PACKS (sélection des 9 packs d'emojis)
   Source : ROADMAP Feature 4.4, EFFETS-VISUELS.md §1
   Bottom sheet avec les 9 packs (Étoiles…Premium), persistance
   via le réglage magicPack (Réglages), application immédiate
   au système magique. Accessible depuis les Réglages et le run.
   ============================================================ */

import { getSettings, saveSettings } from './storage.js';
import { magic, PACKS } from './magic.js';
import { showToast } from './toast.js';
import { router } from './router.js';
import { openModal, closeModal } from './modal.js';

const $ = (s) => document.querySelector(s);

let closeTimer = null;
const burstTimers = new Set();

function clearBurstTimers() {
  for (const timer of burstTimers) clearTimeout(timer);
  burstTimers.clear();
}

/** Pack courant (validé — retombe sur Étoiles si le réglage est invalide). */
function currentPackId() {
  const id = getSettings().magicPack;
  return PACKS[id] ? id : 'etoiles';
}

/** Applique le pack au système magique sans persister (ex. au démarrage). */
function setCurrentPack(packId) {
  magic.setPack(packId);
  updatePackTriggers();
}

/** Synthèse audio Web Audio API pour le retour sonore thématique */
function playPackChime(packId) {
  if (getSettings().sound === false) return;
  try {
    const AudioContext = window.AudioContext || window.webkitAudioContext;
    if (!AudioContext) return;
    const ctx = new AudioContext();

    const freqs = {
      etoiles:   [523.25, 659.25, 783.99],
      feu:       [300, 450, 600],
      ocean:     [440, 554.37, 659.25],
      fleur:     [587.33, 698.46, 880],
      arc:       [523.25, 587.33, 659.25, 783.99],
      fun:       [400, 600, 800],
      halloween: [220, 261.63, 311.13],
      noel:      [659.25, 783.99, 1046.50],
      premium:   [523.25, 659.25, 783.99, 1046.50]
    }[packId] || [523.25, 659.25, 783.99];

    freqs.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = packId === 'feu' ? 'sawtooth' : (packId === 'ocean' ? 'sine' : 'triangle');
      osc.frequency.setValueAtTime(freq, ctx.currentTime + idx * 0.08);

      gain.gain.setValueAtTime(0.12, ctx.currentTime + idx * 0.08);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + idx * 0.08 + 0.35);

      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.start(ctx.currentTime + idx * 0.08);
      osc.stop(ctx.currentTime + idx * 0.08 + 0.38);
    });

    setTimeout(() => ctx.close(), 600);
  } catch (e) {}
}

/** Retour haptique tactile */
function triggerHaptics() {
  if (getSettings().haptics === false) return;
  if (typeof navigator !== 'undefined' && navigator.vibrate) {
    navigator.vibrate([12, 35, 18]);
  }
}

/** Explosion d'émojis thématique s'envolant depuis le bouton cliqué vers le haut */
function triggerPackBurst(packId, clickRect = null) {
  const p = PACKS[packId];
  if (!p || !p.emojis || p.emojis.length === 0) return;

  clearBurstTimers();

  // 1. Halo lumineux d'ambiance sur l'overlay
  const overlay = $('#pack-overlay');
  if (overlay) {
    overlay.className = 'sheet-overlay open glow-' + packId;
  }

  // 2. Retour sonore et haptique
  playPackChime(packId);
  triggerHaptics();

  // 3. Conteneur d'émojis
  let container = $('#pack-burst-container');
  if (!container) {
    container = document.createElement('div');
    container.id = 'pack-burst-container';
    document.body.appendChild(container);
  }

  container.innerHTML = '';

  // Point de départ : depuis la carte cliquée si disponible
  let originX = window.innerWidth / 2;
  let originY = window.innerHeight - 120;
  if (clickRect) {
    originX = clickRect.left + clickRect.width / 2;
    originY = clickRect.top + clickRect.height / 2;
  } else {
    const sheet = $('#pack-sheet');
    if (sheet) originY = sheet.getBoundingClientRect().top + 20;
  }

  const emojis = p.emojis;
  const totalCount = 45;

  for (let i = 0; i < totalCount; i++) {
    const startTimer = setTimeout(() => {
      burstTimers.delete(startTimer);
      if (!container.parentElement) return;
      const el = document.createElement('span');
      const emoji = emojis[Math.floor(Math.random() * emojis.length)];

      const startX = Math.max(2, Math.min(95, (originX / window.innerWidth) * 100 + (Math.random() - 0.5) * 45));
      const startY = originY + (Math.random() - 0.5) * 30;
      const driftX = (Math.random() - 0.5) * 140;
      const fontPx = Math.floor(22 + Math.random() * 28);
      const duration = 1200 + Math.random() * 850;

      el.textContent = emoji;
      el.className = `pack-burst-particle ${packId}`;
      el.style.cssText = `
        left: ${startX}vw;
        top: ${startY}px;
        font-size: ${fontPx}px;
        --drift-x: ${driftX}px;
        --target-y: -${startY + 60}px;
        --burst-dur: ${duration}ms;
      `;

      container.appendChild(el);

      const removeTimer = setTimeout(() => {
        burstTimers.delete(removeTimer);
        el.remove();
      }, duration + 100);
      burstTimers.add(removeTimer);
    }, Math.random() * 1400);
    burstTimers.add(startTimer);
  }
}

/** Sélection utilisateur : persiste (magicPack) puis applique + met à jour le label. */
function selectPack(packId, clickRect = null) {
  saveSettings({ magicPack: packId });
  setCurrentPack(packId);

  // Mise à jour visuelle immédiate de l'élément sélectionné dans la grille + shockwave pop
  const grid = $('#pack-grid');
  if (grid) {
    grid.querySelectorAll('.pack-item').forEach((item) => {
      const isSelected = item.dataset.pack === packId;
      item.classList.toggle('selected', isSelected);
      item.setAttribute('aria-pressed', String(isSelected)); // UI-08
      if (isSelected && clickRect) {
        item.style.transform = 'scale(1.12)';
        setTimeout(() => { item.style.transform = ''; }, 250);
      }
    });
  }

  const p = PACKS[packId];
  if (p) {
    showToast(`Pack "${p.label}" sélectionné ! ✨`);
  }

  // Déclenche l'explosion thématique complète
  triggerPackBurst(packId, clickRect);
}

function renderPackGrid() {
  const grid = $('#pack-grid');
  if (!grid) return;
  const current = currentPackId();
  grid.innerHTML = '';
  for (const id of Object.keys(PACKS)) {
    const p = PACKS[id];
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'pack-item' + (id === current ? ' selected' : '');
    b.dataset.pack = id;
    b.setAttribute('aria-label', p.label);
    b.setAttribute('aria-pressed', String(id === current)); // UI-08
    b.innerHTML = `
      <span class="pack-preview" aria-hidden="true">${p.emojis.map((e, i) => `<span class="pack-pe${i === 0 ? ' lead' : ''}">${e}</span>`).join('')}</span>
      <span class="pack-label">${p.label}</span>
    `;
    b.addEventListener('click', () => {
      const rect = b.getBoundingClientRect();
      selectPack(id, rect);
      if (closeTimer) clearTimeout(closeTimer);
      closeTimer = setTimeout(() => {
        closePackSheet();
      }, 2000);
    });
    grid.appendChild(b);
  }
}

function openPackSheet() {
  if (closeTimer) {
    clearTimeout(closeTimer);
    closeTimer = null;
  }
  renderPackGrid();
  $('#pack-overlay')?.classList.add('open');
  $('#pack-sheet')?.classList.add('open');
  openModal($('#pack-sheet'), { initialFocus: '#pack-grid .pack-item', onEscape: closePackSheet });
}

function closePackSheet() {
  if (closeTimer) {
    clearTimeout(closeTimer);
    closeTimer = null;
  }
  const overlay = $('#pack-overlay');
  if (overlay) overlay.className = 'sheet-overlay';
  $('#pack-sheet')?.classList.remove('open');
  closeModal($('#pack-sheet'));
  clearBurstTimers();
  $('#pack-burst-container')?.replaceChildren();
}

/** Met à jour le libellé du pack courant (Réglages). */
function updatePackTriggers() {
  const p = PACKS[currentPackId()];
  const label = $('#set-pack-label');
  if (label) label.textContent = p.label;
}

/** Swipe vers le bas pour fermer la sheet (MOTION-DESIGN §2.6, iOS-like). */
function enableSwipeDown(sheetId) {
  const sheet = $(sheetId);
  if (!sheet) return;

  let startY = 0, dy = 0, dragging = false, suppressClick = false;

  const onMove = (e) => {
    const y = e.clientY - startY;
    if (!dragging && y > 8) {
      dragging = true;
      sheet.style.transition = 'none'; // on suit le doigt sans inertie
    }
    if (dragging) {
      dy = Math.max(0, y);
      sheet.style.transform = `translateY(${dy}px)`;
    }
  };

  const onEnd = () => {
    const shouldClose = dragging && dy > 90;
    const wasDragging = dragging;
    startY = 0; dy = 0; dragging = false;
    sheet.style.transition = '';
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', onEnd);
    window.removeEventListener('pointercancel', onEnd);
    if (wasDragging) {
      sheet.style.transform = ''; // retour ressort ou fermeture via la classe .open
      suppressClick = true;
      // Le clic est dispatché dans la même tâche que pointerup : la capture le verra.
      // Si le doigt relâche hors de la sheet (pas de clic), on se libère quand même.
      setTimeout(() => { suppressClick = false; }, 0);
      if (shouldClose) closePackSheet();
    }
  };

  sheet.addEventListener('pointerdown', (e) => {
    // Laisse le scroll interne de la grille tranquille
    if (sheet.scrollTop > 0) return;
    startY = e.clientY;
    dy = 0;
    dragging = false;
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onEnd);
    window.addEventListener('pointercancel', onEnd);
  });

  // Avec touch-action: pan-y (nécessaire au scroll de la grille), le navigateur
  // « claim » tout geste vertical en scroll natif (slop ~5px) et envoie
  // pointercancel — le drag de fermeture ne démarrait jamais. Ce listener
  // NON-passif preventDefault dès le PREMIER mouvement vers le bas (dy > 0,
  // pour battre le slop) quand la sheet est en haut : le navigateur renonce au
  // scroll natif et le drag JS reprend la main (son seuil interne > 8 évite
  // qu'un tap déclenche le drag). Un geste vers le haut (scroll de la grille)
  // ou un geste avec sheet scrollée reste natif. Pattern des bottom sheets iOS.
  sheet.addEventListener('touchmove', (e) => {
    // TouchEvent : la position vit dans e.touches[0], pas e.clientY.
    const touchY = e.touches?.[0]?.clientY;
    if (sheet.scrollTop === 0 && startY !== 0 && touchY != null && touchY - startY > 0) {
      e.preventDefault();
    }
  }, { passive: false });

  // Après un vrai drag, on neutralise le clic de l'élément sous le doigt.
  // En phase CAPTURE : exécuté AVANT le handler du pack-item (sinon inopérant).
  sheet.addEventListener('click', (e) => {
    if (suppressClick) {
      e.stopImmediatePropagation();
      e.preventDefault();
    }
  }, true);
}

function initPackSheet() {
  // Applique le pack sauvegardé au démarrage
  setCurrentPack(currentPackId());

  // Ouverture depuis n'importe quel bouton [data-pack-open]
  document.querySelectorAll('[data-pack-open]').forEach((el) => {
    el.addEventListener('click', (e) => {
      e.preventDefault();
      openPackSheet();
    });
  });

  // Fermeture par l'overlay + swipe vers le bas
  $('#pack-overlay')?.addEventListener('click', closePackSheet);
  enableSwipeDown('#pack-sheet');
  ['home', 'settings', 'config', 'fun-config', 'rythme-config', 'calibration', 'countdown', 'run', 'result'].forEach((id) => {
    router.onBack(id, closePackSheet);
  });
}

export { initPackSheet, updatePackTriggers, openPackSheet };
