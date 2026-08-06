/* ============================================================
   ORI-CHALLENGE — PACKS (sélection des 9 packs d'emojis)
   Source : ROADMAP Feature 4.4, EFFETS-VISUELS.md §1
   Bottom sheet avec les 9 packs (Étoiles…Premium), persistance
   via le réglage magicPack (Réglages), application immédiate
   au système magique. Accessible depuis les Réglages et le run.
   ============================================================ */

import { getSettings, saveSettings } from './storage.js';
import { magic, PACKS } from './magic.js';

const $ = (s) => document.querySelector(s);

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

/** Sélection utilisateur : persiste (magicPack) puis applique + met à jour le label. */
function selectPack(packId) {
  saveSettings({ magicPack: packId });
  setCurrentPack(packId);
}

function renderPackGrid() {
  const grid = $('#pack-grid');
  if (!grid) return;
  const current = currentPackId();
  grid.innerHTML = '';
  for (const id of Object.keys(PACKS)) {
    const p = PACKS[id];
    const b = document.createElement('button');
    b.className = 'pack-item' + (id === current ? ' selected' : '');
    b.dataset.pack = id;
    b.setAttribute('aria-label', p.label);
    b.innerHTML = `
      <span class="pack-preview" aria-hidden="true">${p.emojis.map((e, i) => `<span class="pack-pe${i === 0 ? ' lead' : ''}">${e}</span>`).join('')}</span>
      <span class="pack-label">${p.label}</span>
    `;
    b.addEventListener('click', () => {
      selectPack(id);
      closePackSheet();
    });
    grid.appendChild(b);
  }
}

function openPackSheet() {
  renderPackGrid();
  $('#pack-overlay')?.classList.add('open');
  $('#pack-sheet')?.classList.add('open');
}

function closePackSheet() {
  $('#pack-overlay')?.classList.remove('open');
  $('#pack-sheet')?.classList.remove('open');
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
}

export {
  initPackSheet, openPackSheet, closePackSheet,
  updatePackTriggers, setCurrentPack, currentPackId
};
