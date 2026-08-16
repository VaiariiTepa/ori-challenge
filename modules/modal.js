/* Gestionnaire léger des dialogues et bottom sheets de l'application. */

const FOCUSABLE = [
  'a[href]', 'area[href]', 'button:not([disabled])', 'input:not([disabled])',
  'select:not([disabled])', 'textarea:not([disabled])',
  '[contenteditable="true"]', '[tabindex]:not([tabindex="-1"])'
].join(',');

let activeModal = null;

function focusable(root) {
  return [...(root?.querySelectorAll(FOCUSABLE) || [])]
    .filter((el) => el.getClientRects().length > 0 && !el.hasAttribute('aria-hidden'));
}

function focusInitial(root, initialFocus) {
  const target = typeof initialFocus === 'string'
    ? root.querySelector(initialFocus)
    : initialFocus;
  const targetOrFirst = target || focusable(root)[0] || root;
  if (!targetOrFirst.hasAttribute('tabindex')) targetOrFirst.setAttribute('tabindex', '-1');
  targetOrFirst.focus({ preventScroll: true });
}

function onKeyDown(event) {
  const modal = activeModal;
  if (!modal) return;
  if (event.key === 'Escape') {
    event.preventDefault();
    event.stopPropagation();
    if (modal.onEscape) modal.onEscape();
    else closeModal(modal.root);
    return;
  }
  if (event.key !== 'Tab') return;
  const items = focusable(modal.root);
  if (!items.length) {
    event.preventDefault();
    modal.root.focus({ preventScroll: true });
    return;
  }
  const first = items[0];
  const last = items[items.length - 1];
  if (event.shiftKey && (document.activeElement === first || !modal.root.contains(document.activeElement))) {
    event.preventDefault();
    last.focus({ preventScroll: true });
  } else if (!event.shiftKey && (document.activeElement === last || !modal.root.contains(document.activeElement))) {
    event.preventDefault();
    first.focus({ preventScroll: true });
  }
}

function openModal(root, { initialFocus = null, onEscape = null } = {}) {
  if (!root) return;
  if (activeModal?.root !== root) {
    if (activeModal) closeModal(activeModal.root, { restore: false });
    activeModal = {
      root,
      previous: document.activeElement,
      onEscape
    };
    window.addEventListener('keydown', onKeyDown, true);
  } else {
    activeModal.onEscape = onEscape;
  }
  focusInitial(root, initialFocus);
}

function closeModal(root, { restore = true } = {}) {
  if (!activeModal || activeModal.root !== root) return;
  const previous = activeModal.previous;
  activeModal = null;
  window.removeEventListener('keydown', onKeyDown, true);
  if (restore && previous?.isConnected && previous.getClientRects().length > 0) {
    previous.focus({ preventScroll: true });
  }
}

/** Y a-t-il un modal ouvert ? (le router l'utilise pour ne pas voler le focus) */
function hasActiveModal() {
  return activeModal !== null;
}

/** Ferme le modal actif s'il y en a un. Renvoie true si un modal a été fermé.
 *  Utilisé par le back matériel (Android/iOS) : Back doit fermer l'overlay
 *  (onboarding, sheet packs, confirm) au lieu de naviguer derrière. */
function closeActiveModal() {
  if (!activeModal) return false;
  if (activeModal.onEscape) activeModal.onEscape();
  else closeModal(activeModal.root);
  return true;
}

export { openModal, closeModal, hasActiveModal, closeActiveModal };
