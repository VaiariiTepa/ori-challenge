/* Gestionnaire léger des dialogues et bottom sheets de l'application.
   MOD-16 : pile de modales. Ouvrir B au-dessus de A conserve A ; fermer B
   restaure le piège de focus et le focus de A. Un seul écouteur clavier est
   posé tant que la pile est non vide. Le focus de retour ne tombe jamais sur
   un élément désactivé ou masqué (repli : conteneur d'écran, puis body). */

const FOCUSABLE = [
  'a[href]', 'area[href]', 'button:not([disabled])', 'input:not([disabled])',
  'select:not([disabled])', 'textarea:not([disabled])',
  '[contenteditable="true"]', '[tabindex]:not([tabindex="-1"])'
].join(',');

/** Pile des modales ouvertes : { root, previous, onEscape } — sommet = dernier. */
const stack = [];

function top() {
  return stack.length ? stack[stack.length - 1] : null;
}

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

/** Un élément peut-il recevoir le focus de retour ? (connecté, visible, actif) */
function canRestoreFocus(el) {
  if (!el || !el.isConnected || typeof el.focus !== 'function') return false;
  if (el.getClientRects().length === 0) return false;
  if (el.disabled || el.getAttribute?.('aria-disabled') === 'true') return false;
  return true;
}

/** Repli quand l'élément d'origine n'est plus focalisable : son écran, sinon body. */
function fallbackFocus(previous) {
  const screen = previous?.closest?.('.screen');
  const target = screen && screen.getClientRects().length > 0 ? screen : document.body;
  if (!target) return;
  if (target !== document.body && !target.hasAttribute('tabindex')) target.setAttribute('tabindex', '-1');
  try { target.focus({ preventScroll: true }); } catch { /* ignore */ }
}

function onKeyDown(event) {
  const modal = top();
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

/** Rend l'écran actif inerte pendant qu'une modale est ouverte (le focus ne
 *  peut plus fuir vers l'arrière-plan). Jamais si la modale vit dans l'écran. */
function setBackgroundInert(root, value) {
  // Garde-fou : les tests unitaires exécutent ce module avec un DOM minimal.
  if (typeof document === 'undefined' || typeof document.querySelector !== 'function') return;
  const screen = document.querySelector('.screen.active');
  if (!screen || (root && screen.contains(root))) return;
  if (value) screen.setAttribute('inert', '');
  else screen.removeAttribute('inert');
}

function openModal(root, { initialFocus = null, onEscape = null } = {}) {
  if (!root) return;
  const index = stack.findIndex((entry) => entry.root === root);
  if (index === stack.length - 1 && index >= 0) {
    // Déjà au sommet : mise à jour du gestionnaire Échap seulement.
    stack[index].onEscape = onEscape;
  } else {
    let previous = document.activeElement;
    if (index >= 0) {
      // Déjà ouverte plus bas : on la remonte au sommet en gardant son focus d'origine.
      previous = stack[index].previous;
      stack.splice(index, 1);
    }
    if (stack.length === 0) window.addEventListener('keydown', onKeyDown, true);
    stack.push({ root, previous, onEscape });
    setBackgroundInert(root, true);
  }
  focusInitial(root, initialFocus);
}

function closeModal(root, { restore = true } = {}) {
  const index = stack.findIndex((entry) => entry.root === root);
  if (index < 0) return;
  const [entry] = stack.splice(index, 1);
  const wasTop = index === stack.length; // après splice : l'entrée était au sommet
  if (!wasTop) {
    // Modale fermée SOUS une autre : la modale du dessus hérite de son focus
    // d'origine si le sien vivait dans la modale fermée (sinon il serait perdu).
    const above = stack[index];
    if (above && (!above.previous || root.contains?.(above.previous))) above.previous = entry.previous;
  }
  if (stack.length === 0) {
    window.removeEventListener('keydown', onKeyDown, true);
    setBackgroundInert(null, false);
  }
  if (!wasTop || !restore) return;
  if (canRestoreFocus(entry.previous)) {
    entry.previous.focus({ preventScroll: true });
  } else if (top()) {
    focusInitial(top().root, null);
  } else {
    fallbackFocus(entry.previous);
  }
}

/** Y a-t-il un modal ouvert ? (le router l'utilise pour ne pas voler le focus) */
function hasActiveModal() {
  return stack.length > 0;
}

/** Ferme le modal du sommet s'il y en a un. Renvoie true si un modal a été fermé.
 *  Utilisé par le back matériel (Android/iOS) : Back doit fermer l'overlay
 *  (onboarding, sheet packs, confirm) au lieu de naviguer derrière. */
function closeActiveModal() {
  const modal = top();
  if (!modal) return false;
  if (modal.onEscape) modal.onEscape();
  else closeModal(modal.root);
  return true;
}

export { openModal, closeModal, hasActiveModal, closeActiveModal };
